// สมัคร / เข้าสู่ระบบ / ออกจากระบบ / ข้อมูลของฉัน
const express = require("express");
const bcrypt = require("bcryptjs");
const { pool, withTransaction } = require("../db");
const { apiError, readJson, checkInput, findUser, requireLogin } = require("../guards");
const { claimUpload } = require("./uploads");

const router = express.Router();
const BCRYPT_ROUNDS = 10; // ~70ms ต่อครั้ง: ช้าพอให้เดารหัสยาก เร็วพอสำหรับเดโม

// hash ปลอมไว้เทียบเมื่อไม่มีอีเมลนี้ → ตอบช้าเท่ากัน เดาไม่ได้ว่าอีเมลไหนมีบัญชี
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

// รหัสผ่านใหม่: bcrypt อ่านแค่ 72 ไบต์แรก จึงจำกัด 72 ตัวอักษร · ห้าม trim
const NEW_PASSWORD = {
  trim: false,
  min: 8,
  minMessage: "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร",
  max: 72,
  maxMessage: "รหัสผ่านยาวเกินไป",
};

// ออกบัตรใบใหม่ (session id ใหม่) ตอนสมัคร/ล็อกอิน กัน session fixation
// แล้วจดลงบัตรแค่ว่าใคร · regenerate เป็นแบบ callback จึงห่อเป็น Promise ให้ await ได้
function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.userId = userId;
      resolve();
    });
  });
}

router.post("/auth/register", async (req, res) => {
  const input = checkInput(readJson(req));
  const email = input.text("email", { lower: true, email: true });
  const password = input.text("password", NEW_PASSWORD);
  const realName = input.text("realName", { min: 1, minMessage: "กรุณากรอกชื่อจริง", max: 100 });
  const nickname = input.text("nickname", { min: 1, minMessage: "กรุณากรอกชื่อเล่น", max: 50 });
  const contact1 = input.text("contact1", { max: 100, optional: true });
  const contact2 = input.text("contact2", { max: 100, optional: true });
  input.done();

  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  let userId;
  try {
    const [result] = await pool.query(
      `INSERT INTO users (email, password_hash, real_name, nickname, contact1, contact2)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [email, passwordHash, realName, nickname, contact1 || null, contact2 || null],
    );
    userId = result.insertId;
  } catch (error) {
    // email เป็น UNIQUE ฐานข้อมูลจึงไม่ยอมให้ซ้ำ แม้สมัครพร้อมกัน
    if (error.code === "ER_DUP_ENTRY") throw apiError(409, "EMAIL_TAKEN", "อีเมลนี้ถูกใช้แล้ว");
    throw error;
  }

  await startSession(req, userId); // สมัครเสร็จ ล็อกอินให้เลย
  res.status(201).json({ user: await findUser(userId) });
});

router.post("/auth/login", async (req, res) => {
  const input = checkInput(readJson(req));
  const email = input.text("email", { lower: true, min: 1 });
  const password = input.text("password", { trim: false, min: 1 });
  input.done();

  const [rows] = await pool.query("SELECT id, password_hash AS passwordHash FROM users WHERE email = ?", [email]);
  const account = rows[0];
  const passwordMatches = await bcrypt.compare(password, account ? account.passwordHash : DUMMY_HASH);
  // ไม่มีอีเมล กับ รหัสผิด ตอบเหมือนกันทุกตัวอักษร
  if (!account || !passwordMatches) throw apiError(401, "BAD_CREDENTIALS", "อีเมลหรือรหัสผ่านไม่ถูกต้อง");

  await startSession(req, account.id);
  res.json({ user: await findUser(account.id) });
});

// ลบ session ในฐานข้อมูลด้วย → cookie เก่าที่ถูกก๊อปไปใช้ไม่ได้ทันที · ไม่ล็อกอินก็เรียกได้
router.post("/auth/logout", (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("session");
    res.status(204).end();
  });
});

router.get("/auth/me", requireLogin, (req, res) => {
  res.json({ user: req.user });
});

// ส่งเฉพาะช่องที่จะแก้ · null หรือช่องติดต่อว่าง = ลบค่า · อีเมล/ชื่อจริงแก้ทางนี้ไม่ได้ (ถูกเมิน)
router.patch("/auth/me", requireLogin, async (req, res) => {
  const input = checkInput(readJson(req));
  const nickname = input.text("nickname", { min: 1, minMessage: "กรุณากรอกชื่อเล่น", max: 50, optional: true });
  // รูปจากชุดที่มีให้ (photoKey) หรือรูปที่อัปเอง (photoUrl จาก POST /api/uploads)
  const photoKey = input.text("photoKey", {
    pattern: /^[a-z0-9_-]{1,40}$/,
    patternMessage: "photoKey ไม่ถูกต้อง",
    optional: true,
    nullable: true,
  });
  const photoUrl = input.text("photoUrl", { max: 500, optional: true, nullable: true });
  const contact1 = input.text("contact1", { max: 100, optional: true, nullable: true });
  const contact2 = input.text("contact2", { max: 100, optional: true, nullable: true });
  input.done();

  const changes = {};
  if (nickname !== undefined) changes.nickname = nickname;
  if (photoKey !== undefined) {
    changes.photo_key = photoKey;
    changes.photo_url = null; // เลือกรูปจากชุด = เลิกใช้รูปที่อัปไว้ (ส่ง photoUrl มาด้วยจะทับบรรทัดนี้)
  }
  if (photoUrl !== undefined) changes.photo_url = photoUrl;
  if (contact1 !== undefined) changes.contact1 = contact1 || null;
  if (contact2 !== undefined) changes.contact2 = contact2 || null;
  if (Object.keys(changes).length > 0) {
    // SET ? กับ object = mysql2 เขียน "คอลัมน์ = ค่า" ให้ (ชื่อคอลัมน์มาจากโค้ดข้างบนเท่านั้น)
    await withTransaction(async (conn) => {
      // ได้เฉพาะรูปที่ตัวเองอัป และยังไม่ได้ใช้ที่อื่น (null = ลบรูป ไม่ต้องตรวจ)
      if (typeof photoUrl === "string") changes.photo_url = await claimUpload(conn, req.user.id, photoUrl, "PHOTO");
      await conn.query("UPDATE users SET ? WHERE id = ?", [changes, req.user.id]);
    });
  }
  res.json({ user: await findUser(req.user.id) });
});

router.post("/auth/password", requireLogin, async (req, res) => {
  const input = checkInput(readJson(req));
  const currentPassword = input.text("currentPassword", {
    trim: false,
    min: 1,
    minMessage: "กรุณากรอกรหัสผ่านเดิม",
    max: 72,
  });
  const newPassword = input.text("newPassword", NEW_PASSWORD);
  input.done();

  const [rows] = await pool.query("SELECT password_hash AS passwordHash FROM users WHERE id = ?", [req.user.id]);
  const oldHash = rows[0].passwordHash;
  if (!(await bcrypt.compare(currentPassword, oldHash))) {
    throw apiError(403, "WRONG_PASSWORD", "รหัสผ่านเดิมไม่ถูกต้อง");
  }
  if (newPassword === currentPassword) {
    throw apiError(400, "SAME_PASSWORD", "รหัสผ่านใหม่ต้องไม่ซ้ำรหัสผ่านเดิม");
  }
  const newHash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
  // เปลี่ยนเฉพาะเมื่อ hash ยังเป็นตัวที่เพิ่งตรวจ → กดพร้อมกันสองครั้ง สำเร็จแค่ครั้งเดียว
  const [result] = await pool.query("UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?", [
    newHash,
    req.user.id,
    oldHash,
  ]);
  if (result.affectedRows !== 1) {
    throw apiError(409, "PASSWORD_CHANGED", "รหัสผ่านเพิ่งถูกเปลี่ยนไปแล้ว ลองใหม่อีกครั้ง");
  }
  res.json({ ok: true });
});

module.exports = router;
