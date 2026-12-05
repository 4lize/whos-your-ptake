// บ้าน: สร้าง / เข้าด้วยรหัส / ตั้งค่า / รหัสเข้าบ้าน / สมาชิก / อวตาร / ออกจากบ้าน
const express = require("express");
const { randomInt } = require("node:crypto");
const { pool: db, withTransaction } = require("../db");
const { apiError, parseId, readJson, checkInput, HAS_PAIR, requireLogin, requireMember, requireAdmin } = require("../guards");
const rules = require("../rules");
const { claimUpload } = require("./uploads");
const { writeWithAvatar, ensureAvatar, avatarColumns } = require("../avatars");
const { findMembers, closePairing, lockPool } = require("./pairing");
const { scoreOf } = require("./karma");

const router = express.Router();

// รหัสเข้าบ้าน: ตัดตัวที่อ่านสับสนออก (0/O, 1/I/L) · พิมพ์เล็ก/ขีด/เว้นวรรคได้ตอนกรอก
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const generateJoinCode = () => Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
const normalizeJoinCode = (input) => input.toUpperCase().replace(/[^A-Z0-9]/g, "");

const AVATAR_NAME = { min: 1, minMessage: "กรุณาตั้งชื่ออวตาร", max: 40 };
// รหัสรูป preset · รูปที่อัปเองส่งแยกใน avatarUrl
const AVATAR_KEY = { pattern: /^[a-z0-9_-]{1,40}$/, patternMessage: "avatarKey ไม่ถูกต้อง" };

const avatarNameTaken = () => apiError(409, "AVATAR_NAME_TAKEN", "ชื่ออวตารนี้มีคนใช้แล้วในบ้านนี้");
const alreadyMember = () => apiError(409, "ALREADY_MEMBER", "คุณอยู่ในบ้านนี้แล้ว");
const memberNotFound = () => apiError(404, "MEMBER_NOT_FOUND", "ไม่พบสมาชิกในบ้านนี้");
const avatarRequired = () => apiError(400, "AVATAR_REQUIRED", "พี่เทคต้องตั้งชื่อและรูปอวตารก่อน");

// ช่องอวตารจาก body · avatarUrl: null = ไม่เอารูปอัป · ข้อความว่างปล่อยให้ claimUpload ปฏิเสธ (BAD_IMAGE_URL)
const readAvatar = (input, { nameRequired = false } = {}) => ({
  avatarName: input.text("avatarName", { ...AVATAR_NAME, optional: !nameRequired }),
  avatarKey: input.text("avatarKey", { ...AVATAR_KEY, optional: true }),
  avatarUrl: input.text("avatarUrl", { max: 500, optional: true, nullable: true }),
});

// รวมกับของเดิมแล้วตรวจ: url ที่ส่งมาใหม่ต้องเป็นรูปที่ตัวเองอัป · ชื่อใหม่ต้องไม่บอกใบ้ว่าใคร
// auto = ช่องว่างปล่อยให้ระบบเติมตอนบันทึก (writeWithAvatar) · ไม่ใช่ auto = ต้องครบ
async function resolveAvatar(conn, { poolId, userId, sent, old, joiner, auto = false }) {
  const avatar = auto ? rules.overlayAvatar(sent, old) : rules.mergeAvatar(sent, old);
  if (!avatar) throw avatarRequired();
  if (sent.avatarUrl != null) avatar.avatarUrl = await claimUpload(conn, userId, sent.avatarUrl);
  // ตรวจเฉพาะชื่อใหม่ · ชื่อซ้ำให้ UNIQUE ตัดสิน (แถวตัวเองไม่นับว่าซ้ำอยู่แล้ว)
  if (sent.avatarName) await assertAvatarNameAllowed(conn, poolId, sent.avatarName, joiner);
  return avatar;
}

async function assertAvatarNameAllowed(conn, poolId, avatarName, joiner) {
  const people = await findMembers(conn, "m.pool_id = ?", [poolId]);
  if (rules.avatarNameReveals(avatarName, joiner ? [...people, joiner] : people)) {
    throw apiError(409, "AVATAR_NAME_REVEALS", "ชื่ออวตารห้ามตรงกับชื่อจริงหรือชื่อเล่นของสมาชิกในบ้าน");
  }
}

const POOL_COLUMNS = `p.id, p.name, p.description, p.start_at AS startAt, p.end_at AS endAt,
  p.created_at AS createdAt`;
const MY_COLUMNS = `m.id, m.pool_id AS poolId, m.role, m.base_role AS baseRole, ${HAS_PAIR}, m.is_admin AS isAdmin,
  m.avatar_name AS avatarName, m.avatar_key AS avatarKey, m.avatar_url AS avatarUrl, m.joined_at AS joinedAt`;

async function findPool(poolId) {
  const [rows] = await db.query(`SELECT ${POOL_COLUMNS} FROM pools p WHERE p.id = ?`, [poolId]);
  return rows[0];
}

// ตัวฉันในบ้าน + pool แบบที่หน้าเว็บรอรับ
async function myMembership(poolId, userId, now) {
  const [rows] = await db.query(`SELECT ${MY_COLUMNS} FROM pool_members m WHERE m.pool_id = ? AND m.user_id = ?`, [
    poolId,
    userId,
  ]);
  const pool = await findPool(poolId);
  const member = rules.withRights(rows[0], pool, now);
  return {
    pool: rules.poolView(pool, now),
    member: rules.myMemberView(member),
    needsAvatar: rules.needsAvatar(member),
  };
}

async function getJoinCodes(poolId) {
  const [rows] = await db.query("SELECT role, code FROM join_codes WHERE pool_id = ?", [poolId]);
  const codeOf = (role) => rows.find((r) => r.role === role)?.code ?? "";
  return { senior: codeOf("SENIOR"), junior: codeOf("JUNIOR") };
}

// ---------- บ้าน ----------

// ผู้สร้างเข้าบ้านเป็นพี่ + ผู้ดูแลเสมอ
router.post("/pools", requireLogin, async (req, res) => {
  const now = new Date();
  const input = checkInput(readJson(req));
  const name = input.text("name", { min: 1, minMessage: "กรุณาตั้งชื่อบ้าน", max: 100 });
  const description = input.text("description", { max: 500, optional: true });
  const startAt = input.isoDate("startAt", "startAt ต้องเป็นเวลา ISO เช่น 2026-12-04T01:00:00.000Z");
  const endAt = input.isoDate("endAt", "endAt ต้องเป็นเวลา ISO");
  if (startAt && endAt && startAt >= endAt) input.bad("endAt", "เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด");
  input.done();
  if (endAt <= now) throw apiError(400, "END_IN_PAST", "เวลาสิ้นสุดต้องอยู่ในอนาคต");

  // รหัสสุ่มอาจชนของบ้านอื่น (UNIQUE) → ลองใหม่ทั้งก้อน
  for (let attempt = 1; ; attempt++) {
    const codes = { senior: generateJoinCode(), junior: generateJoinCode() };
    try {
      const poolId = await withTransaction(async (conn) => {
        const [created] = await conn.query(
          "INSERT INTO pools (name, description, start_at, end_at, created_by_id) VALUES (?, ?, ?, ?, ?)",
          [name, description ?? "", startAt, endAt, req.user.id],
        );
        await conn.query("INSERT INTO join_codes (pool_id, role, code) VALUES (?, 'SENIOR', ?), (?, 'JUNIOR', ?)", [
          created.insertId,
          codes.senior,
          created.insertId,
          codes.junior,
        ]);
        await writeWithAvatar(conn, created.insertId, rules.NO_AVATAR, (avatar) =>
          conn.query("INSERT INTO pool_members SET ?", [
            { pool_id: created.insertId, user_id: req.user.id, role: "SENIOR", is_admin: true, ...avatarColumns(avatar) },
          ]),
        );
        return created.insertId;
      });
      const mine = await myMembership(poolId, req.user.id, now);
      return res.status(201).json({ ...mine, codes });
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY" || attempt >= 5) throw error;
    }
  }
});

router.get("/pools", requireLogin, async (req, res) => {
  const now = new Date();
  const [members] = await db.query(
    `SELECT ${MY_COLUMNS} FROM pool_members m WHERE m.user_id = ? AND m.status = 'ACTIVE' ORDER BY m.id DESC`,
    [req.user.id],
  );
  const pools = [];
  for (const member of members) {
    const pool = await findPool(member.poolId);
    pools.push({ pool: rules.poolView(pool, now), member: rules.myMemberView(rules.withRights(member, pool, now)) });
  }
  res.json({ pools });
});

// เข้าบ้านด้วยรหัส: บทบาทมาจากรหัส · รหัสพี่: อวตารที่ส่งมา หรือของเดิมที่ค้างในแถว ช่องที่ว่างระบบสุ่มให้
// askAvatar: true = ถ้ารหัสนี้เป็นของพี่และอวตารยังไม่ครบ ให้ตอบ AVATAR_REQUIRED ก่อน (หน้าเว็บใช้เปิดขั้นตั้งอวตาร)
// คนที่เคยออกไปกลับด้วยรหัสบทบาทไหนก็ได้ (เจ้าของ 2026-12-04) กลับมาแบบไม่มีคู่และไม่ใช่ผู้ดูแล
router.post("/pools/join", requireLogin, async (req, res) => {
  const now = new Date();
  const input = checkInput(readJson(req));
  const rawCode = input.text("code", { min: 1, minMessage: "กรุณากรอกรหัสเข้าบ้าน", max: 40 });
  // ช่องอวตารของรหัสน้องถูกเมิน แต่ยังตรวจชนิดข้อมูลเหมือนกัน
  const sent = readAvatar(input);
  const askAvatar = input.boolean("askAvatar", { optional: true });
  input.done();

  const code = normalizeJoinCode(rawCode);
  const [codes] = await db.query("SELECT pool_id AS poolId, role FROM join_codes WHERE code = ?", [code]);
  const joinCode = codes[0];
  if (!joinCode) throw apiError(404, "INVALID_CODE", "รหัสเข้าบ้านไม่ถูกต้อง");
  const { poolId, role } = joinCode;
  if (rules.poolPhase(await findPool(poolId), now) === "REVEALED") {
    throw apiError(409, "POOL_REVEALED", "บ้านนี้เฉลยไปแล้ว เข้าร่วมไม่ได้");
  }
  const [rows] = await db.query(
    `SELECT id, status, avatar_name AS avatarName, avatar_key AS avatarKey, avatar_url AS avatarUrl
       FROM pool_members WHERE pool_id = ? AND user_id = ?`,
    [poolId, req.user.id],
  );
  const existing = rows[0]; // เคยอยู่แล้วออกไป (LEFT) = ใช้แถวเดิม
  if (existing?.status === "ACTIVE") throw alreadyMember();

  let avatar = null; // รหัสน้อง: ช่องอวตารถูกเมิน
  if (role === "SENIOR") {
    // ช่องที่ส่งมาทับของเดิม ช่องที่ไม่ส่งใช้ของเดิม (ออกหลังเริ่มกิจกรรม อวตารยังอยู่ในแถว)
    if (askAvatar && !rules.isAvatarComplete(rules.overlayAvatar(sent, existing))) {
      throw apiError(400, "AVATAR_REQUIRED", "พี่เทคตั้งชื่อและรูปอวตารได้ตอนเข้าบ้าน");
    }
    avatar = await resolveAvatar(db, { poolId, userId: req.user.id, sent, old: existing, joiner: req.user, auto: true });
  }

  const save = async (filled) => {
    const columns = avatarColumns(filled ?? rules.NO_AVATAR);
    if (!existing) {
      await db.query("INSERT INTO pool_members SET ?", [{ pool_id: poolId, user_id: req.user.id, role, ...columns }]);
      return;
    }
    // เงื่อนไข status = 'LEFT' กันกดพร้อมกันสองครั้ง · คนที่โดนเตะกลับเข้าได้เหมือนคนที่ออกเอง (เจ้าของ 2026-12-05)
    const [updated] = await db.query("UPDATE pool_members SET ? WHERE id = ? AND status = 'LEFT'", [
      { status: "ACTIVE", role, base_role: null, is_admin: false, ...columns },
      existing.id,
    ]);
    if (updated.affectedRows !== 1) throw alreadyMember();
  };

  try {
    await writeWithAvatar(db, poolId, avatar, save);
  } catch (error) {
    // มี UNIQUE สองตัว ต้องดูว่าชนตัวไหน: ชื่ออวตารซ้ำ หรือเป็นสมาชิกอยู่แล้ว
    if (error.code !== "ER_DUP_ENTRY") throw error;
    throw error.message.includes("uq_members_pool_avatar") ? avatarNameTaken() : alreadyMember();
  }
  res.status(201).json(await myMembership(poolId, req.user.id, now));
});

// รายชื่อผู้ดูแล รวมคนที่ออกไปหลังจบกิจกรรม (ยังขึ้นเป็นผู้ดูแล แต่ไม่มีอำนาจ เพราะทุกด่านเช็ก status = 'ACTIVE')
async function findAdmins(poolId) {
  const [rows] = await db.query(
    `SELECT m.id AS memberId, u.real_name AS realName, u.nickname, u.photo_key AS photoKey, u.photo_url AS photoUrl, m.status
       FROM pool_members m JOIN users u ON u.id = m.user_id
      WHERE m.pool_id = ? AND m.is_admin ORDER BY m.id`,
    [poolId],
  );
  return rows.map(({ status, ...admin }) => ({ ...admin, left: status === "LEFT" }));
}

router.get("/pools/:poolId", requireLogin, requireMember, async (req, res) => {
  res.json({
    pool: rules.poolView(req.pool, new Date()),
    member: rules.myMemberView(req.member),
    needsAvatar: rules.needsAvatar(req.member),
    admins: await findAdmins(req.pool.id),
    // รหัสเข้าบ้านให้เฉพาะผู้ดูแล
    ...(req.member.isAdmin ? { codes: await getJoinCodes(req.pool.id) } : {}),
  });
});

const DATE_ERRORS = {
  REVEALED: [409, "POOL_REVEALED", "บ้านนี้เฉลยไปแล้ว แก้วันไม่ได้"],
  STARTED: [409, "POOL_STARTED", "กิจกรรมเริ่มแล้ว แก้เวลาเริ่มไม่ได้"],
  END_IN_PAST: [400, "END_IN_PAST", "เวลาสิ้นสุดต้องอยู่ในอนาคต"],
  BAD_RANGE: [400, "BAD_DATES", "เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด"],
};

// ส่งเฉพาะช่องที่จะแก้
router.patch("/pools/:poolId", requireLogin, requireAdmin, async (req, res) => {
  const now = new Date();
  const input = checkInput(readJson(req));
  const name = input.text("name", { min: 1, minMessage: "กรุณาตั้งชื่อบ้าน", max: 100, optional: true });
  const description = input.text("description", { max: 500, optional: true });
  const startAt = input.isoDate("startAt", "startAt ต้องเป็นเวลา ISO", { optional: true });
  const endAt = input.isoDate("endAt", "endAt ต้องเป็นเวลา ISO", { optional: true });
  input.done();

  await withTransaction(async (conn) => {
    // ล็อกแถวบ้านก่อนตรวจ: มีคนกดเฉลย/แก้วันพร้อมกันไม่ได้
    const [rows] = await conn.query(
      "SELECT start_at AS startAt, end_at AS endAt FROM pools WHERE id = ? FOR UPDATE",
      [req.pool.id],
    );
    const check = rules.checkPoolDates(rows[0], { startAt, endAt }, now);
    if (!check.ok) throw apiError(...DATE_ERRORS[check.reason]);

    const changes = {};
    if (name !== undefined) changes.name = name;
    if (description !== undefined) changes.description = description;
    if (check.changes.startAt) changes.start_at = check.changes.startAt;
    if (check.changes.endAt) changes.end_at = check.changes.endAt;
    if (Object.keys(changes).length > 0) await conn.query("UPDATE pools SET ? WHERE id = ?", [changes, req.pool.id]);
  });
  res.json({ pool: rules.poolView(await findPool(req.pool.id), now) });
});

router.post("/pools/:poolId/codes/regenerate", requireLogin, requireAdmin, async (req, res) => {
  const input = checkInput(readJson(req));
  const role = input.oneOf("role", ["SENIOR", "JUNIOR"]);
  input.done();

  for (let attempt = 1; ; attempt++) {
    try {
      await db.query("UPDATE join_codes SET code = ? WHERE pool_id = ? AND role = ?", [
        generateJoinCode(),
        req.pool.id,
        role,
      ]);
      break;
    } catch (error) {
      if (error.code !== "ER_DUP_ENTRY" || attempt >= 5) throw error;
    }
  }
  res.json({ codes: await getJoinCodes(req.pool.id) });
});

// ---------- สมาชิก ----------

router.get("/pools/:poolId/members", requireLogin, requireMember, async (req, res) => {
  const query = checkInput({ ...req.query });
  const role = query.oneOf("role", ["SENIOR", "JUNIOR", "OBSERVER"], { optional: true });
  // หน้าข้อมูลบ้านแสดงคนที่ออกไปแบบจางๆ · กระดานจับคู่และตัวเลือกคนไม่ส่งค่านี้ จึงไม่มีวันเห็นคนที่ออกแล้ว
  const includeLeft = query.oneOf("includeLeft", ["true", "false"], { optional: true }) === "true";
  query.done();

  const options = { includeLeft };
  const rows = role
    ? await findMembers(db, "m.pool_id = ? AND m.role = ?", [req.pool.id, role], options)
    : await findMembers(db, "m.pool_id = ?", [req.pool.id], options);
  const now = new Date();
  const revealed = rules.isRevealed(req.pool, now);
  const view = (row) => {
    const left = row.status === "LEFT";
    // คนที่ออกไปแล้วไม่มีสิทธิ์อะไร · ความลับ (อวตาร) ใช้กติกาเดียวกับคนที่ยังอยู่
    const member = left ? { ...row, rights: "OBSERVER" } : rules.withRights(row, req.pool, now);
    return { ...rules.memberView(member, req.member, revealed), ...(includeLeft ? { left } : {}) };
  };
  res.json({ members: rows.map(view) });
});

// ตั้ง/แก้อวตารของฉัน (พี่เท่านั้น แก้ได้ทุกช่วง) · ต้องอยู่ก่อน route /members/:memberId
// { avatarName, avatarKey?, avatarUrl? } · ไม่ส่งรูปเลย = เปลี่ยนแต่ชื่อ
router.patch("/pools/:poolId/members/me", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const sent = readAvatar(input, { nameRequired: true });
  input.done();
  if (rules.rightsOf(req.member) !== "SENIOR") throw apiError(403, "SENIOR_ONLY", "เฉพาะพี่เทคที่ตั้งอวตารได้");
  const avatar = await resolveAvatar(db, { poolId: req.pool.id, userId: req.user.id, sent, old: req.member });

  try {
    await db.query("UPDATE pool_members SET avatar_name = ?, avatar_key = ?, avatar_url = ? WHERE id = ?", [
      avatar.avatarName,
      avatar.avatarKey,
      avatar.avatarUrl,
      req.member.id,
    ]);
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw avatarNameTaken();
    throw error;
  }
  res.json({ member: rules.myMemberView({ ...req.member, ...avatar }) });
});

// จำนวนผู้ดูแลคนอื่นที่ยังอยู่ (บ้านต้องเหลืออย่างน้อย 1 คน) · เรียกหลังล็อกแถวบ้านแล้วเท่านั้น
async function otherAdmins(conn, poolId, memberId) {
  const [rows] = await conn.query(
    "SELECT COUNT(*) AS total FROM pool_members WHERE pool_id = ? AND is_admin AND status = 'ACTIVE' AND id <> ?",
    [poolId, memberId],
  );
  return rows[0].total;
}

// เอาคนออกจากบ้าน (ออกเอง หรือผู้ดูแลเตะ ผลเหมือนกัน) · เรียกใน transaction หลังล็อกแถวบ้านแล้ว
// ไม่ลบแถวสมาชิก (โพสต์ ข้อความ คะแนนยังอยู่) แค่เป็น LEFT · actorId = คนกด (ตัวเอง หรือผู้ดูแล)
async function removeMember(conn, { pool, memberId, actorId, isKick, now }) {
  const phase = rules.poolPhase(pool, now);
  // คู่ของเขาจบแบบเดียวกับผู้ดูแลกดยกเลิกคู่ (ดู closePairing: มีประวัติ = ห้องอ่านอย่างเดียว · ไม่มี = ลบ)
  await endPairsOf(conn, pool.id, memberId, phase, now);

  // สิทธิ์สวมรอยที่เขาขอค้างไว้จบ · ภารกิจที่เขาเป็นเจ้าของหรือคนทำถูกยกเลิก
  await conn.query(
    `UPDATE impersonation_grants SET status = 'ENDED', end_reason = 'STOPPED', ended_at = ?, active_pairing_id = NULL
      WHERE pool_id = ? AND impersonator_id = ? AND status IN ('PENDING', 'ACTIVE')`,
    [now, pool.id, memberId],
  );
  await conn.query(
    `UPDATE missions SET status = 'CANCELLED', cancelled_at = ?, cancelled_by_id = ?
      WHERE status IN ('OPEN', 'ACCEPTED', 'SUBMITTED')
        AND (doer_id = ? OR post_id IN (SELECT id FROM posts WHERE pool_id = ? AND author_id = ?))`,
    [now, actorId, memberId, pool.id, memberId],
  );
  // อวตารยังต้องเก็บไหม (ดู rules) · คู่ของเขาที่ยังเหลือในตารางตอนนี้ = ห้องประวัติที่ยังแสดงอวตารของเขา
  // ห้องอวตารก็แสดงอวตารเดียวกัน: ถ้าลบตอนเขาออก น้องจะเอาไปเทียบกับคนที่หายจากรายชื่อได้
  const [history] = await conn.query(
    `SELECT id FROM pairings WHERE senior_id = ?
      UNION ALL
     SELECT r.id FROM chat_room_members rm JOIN chat_rooms r ON r.id = rm.room_id
      WHERE rm.member_id = ? AND r.type = 'AVATAR'
      LIMIT 1`,
    [memberId, memberId],
  );
  const freeAvatar = rules.keepsAvatarOnLeave(phase, history.length > 0) ? "" : ", avatar_name = NULL, avatar_key = NULL, avatar_url = NULL";
  // ออกเองหลังจบกิจกรรม: เก็บ is_admin ไว้ให้ยังขึ้นในรายชื่อผู้ดูแล · กรณีอื่นถอด
  const dropAdmin = !isKick && phase === "REVEALED" ? "" : ", is_admin = FALSE";
  await conn.query(
    `UPDATE pool_members SET status = 'LEFT'${dropAdmin}, kicked_at = ?${freeAvatar} WHERE id = ?`,
    [isKick ? now : null, memberId],
  );
}

// ปิดทุกคู่ที่ยังใช้งานของคนนี้ (พี่อาจมีน้องหลายคน) · FOR UPDATE กันผู้ดูแลย้ายคู่เดียวกันพร้อมกัน
async function endPairsOf(conn, poolId, memberId, phase, now) {
  const [pairs] = await conn.query(
    `SELECT id FROM pairings
      WHERE pool_id = ? AND (senior_id = ? OR junior_id = ?) AND active_junior_id IS NOT NULL FOR UPDATE`,
    [poolId, memberId, memberId],
  );
  for (const pair of pairs) await closePairing(conn, pair.id, phase, now);
}

// ออกจากบ้าน: ออกได้ทุกช่วง · ก่อนจบ ผู้ดูแลคนสุดท้ายออกไม่ได้ (บ้านที่ไม่มีผู้ดูแลจะจับคู่หรือเฉลยไม่ได้)
// จบแล้ว (REVEALED) ผู้ดูแลออกได้ไม่มีเงื่อนไข (เจ้าของ 2026-12-05)
router.delete("/pools/:poolId/members/me", requireLogin, requireMember, async (req, res) => {
  const now = new Date();
  const me = req.member.id;
  const poolId = req.pool.id;

  await withTransaction(async (conn) => {
    // ล็อกบ้าน: แอดมินสองคนกดออกพร้อมกัน ต้องมีคนหนึ่งโดนกฎ "แอดมินคนสุดท้าย"
    await lockPool(conn, poolId);
    const [rows] = await conn.query(
      "SELECT is_admin AS isAdmin FROM pool_members WHERE id = ? AND status = 'ACTIVE'",
      [me],
    );
    if (!rows[0]) throw apiError(404, "POOL_NOT_FOUND", "ไม่พบบ้านนี้");
    // อ่านวันของบ้านใหม่หลังได้ล็อก: อาจเพิ่งมีการยกเลิกเฉลย
    const [[dates]] = await conn.query(
      "SELECT start_at AS startAt, end_at AS endAt FROM pools WHERE id = ?",
      [poolId],
    );
    const pool = { ...req.pool, ...dates };
    if (rows[0].isAdmin && !rules.isRevealed(pool, now) && (await otherAdmins(conn, poolId, me)) === 0) {
      throw apiError(409, "LAST_ADMIN", "บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน ตั้งคนอื่นเป็นผู้ดูแลก่อนออก");
    }
    await removeMember(conn, { pool, memberId: me, actorId: me, isKick: false, now });
  });
  res.json({ ok: true });
});

// ผู้ดูแลเตะสมาชิกออกจากบ้าน · ผลเหมือนเขากดออกเอง (บันทึก kicked_at ไว้เป็นประวัติ) และกลับเข้าด้วยรหัสได้
router.delete("/pools/:poolId/members/:memberId", requireLogin, requireAdmin, async (req, res) => {
  const now = new Date();
  const memberId = parseId(req.params.memberId, "member");
  const poolId = req.pool.id;
  if (memberId === req.member.id) {
    throw apiError(400, "CANNOT_KICK_SELF", "นำตัวเองออกไม่ได้ ใช้ปุ่มออกจากบ้าน");
  }

  await withTransaction(async (conn) => {
    await lockPool(conn, poolId);
    const [target] = await findMembers(conn, "m.id = ? AND m.pool_id = ?", [memberId, poolId]);
    if (!target) throw memberNotFound();
    // ผู้ดูแลสองคนเตะกันพร้อมกัน: คนมาทีหลังต้องไม่ทำให้บ้านเหลือผู้ดูแล 0 คน
    if (target.isAdmin && (await otherAdmins(conn, poolId, memberId)) === 0) {
      throw apiError(409, "LAST_ADMIN", "บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน");
    }
    await removeMember(conn, { pool: req.pool, memberId, actorId: req.member.id, isKick: true, now });
  });
  res.json({ ok: true });
});

// ---------- ย้ายกล่อง: ยังไม่จับคู่ ↔ ผู้สังเกตการณ์ ----------

const BOXES = ["UNPAIRED", "OBSERVER"];

/**
 * ย้ายคน 1 คนเข้ากล่อง · เรียกใน transaction หลังล็อกแถวบ้านแล้ว
 * byAdmin = ผู้ดูแลลาก (คู่ของเขาจบให้) · ย้ายตัวเองตอนมีคู่ไม่ได้ · อยู่กล่องนั้นแล้ว = ไม่ทำอะไร
 * ตรวจให้ครบก่อนค่อยแก้ข้อมูล (error แล้ว transaction ย้อนทั้งก้อนอยู่ดี)
 */
// userId = เจ้าของแถว (ใช้ตรวจ url รูปอัป) · sent ว่าง = ผู้ดูแลลาก ใช้อวตารเดิม ช่องที่ว่างระบบสุ่มให้
async function moveToBox(conn, { pool, target, to, byAdmin, sent = {}, userId, now }) {
  if (target.hasPair && !byAdmin) throw apiError(409, "PAIRED", "คุณมีคู่อยู่ ให้ผู้ดูแลเป็นคนย้าย");
  const inBox = to === "OBSERVER" ? target.role === "OBSERVER" : target.role !== "OBSERVER" && !target.hasPair;
  if (inBox) return;

  let changes = { role: "OBSERVER", base_role: target.role };
  if (to === "UNPAIRED") {
    const role = rules.baseRoleOf(target);
    if (role === "JUNIOR" && target.isAdmin) {
      throw apiError(409, "JUNIOR_ADMIN", "น้องเทคเป็นผู้ดูแลบ้านไม่ได้ ถอดสิทธิ์ผู้ดูแลก่อน");
    }
    changes = { role, base_role: null };
  }
  // พี่ต้องมีอวตารครบไม่ว่าย้ายไปกล่องไหน · ช่องที่ส่งมา (ตอนกลับไปยังไม่จับคู่) แทนของเดิม กติกาเดียวกับตอนเข้าบ้าน
  const avatar = rules.isSeniorMember(target)
    ? await resolveAvatar(conn, { poolId: pool.id, userId, sent: to === "UNPAIRED" ? sent : {}, old: target, auto: true })
    : null;

  await endPairsOf(conn, pool.id, target.id, rules.poolPhase(pool, now), now);
  try {
    await writeWithAvatar(conn, pool.id, avatar, (filled) =>
      conn.query("UPDATE pool_members SET ? WHERE id = ?", [
        { ...changes, ...(filled ? avatarColumns(filled) : {}) },
        target.id,
      ]),
    );
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") throw avatarNameTaken();
    throw error;
  }
}

async function findActiveMember(conn, poolId, memberId) {
  const [member] = await findMembers(conn, "m.id = ? AND m.pool_id = ?", [memberId, poolId]);
  if (!member) throw memberNotFound();
  return member;
}

// ย้ายตัวเอง { to, avatarName?, avatarKey?, avatarUrl? } · ได้ทุกช่วง · ต้องอยู่ก่อน route /members/:memberId/move
router.post("/pools/:poolId/members/me/move", requireLogin, requireMember, async (req, res) => {
  const input = checkInput(readJson(req));
  const to = input.oneOf("to", BOXES);
  const sent = readAvatar(input);
  input.done();
  const now = new Date();

  await withTransaction(async (conn) => {
    await lockPool(conn, req.pool.id);
    const target = await findActiveMember(conn, req.pool.id, req.member.id);
    await moveToBox(conn, { pool: req.pool, target, to, byAdmin: false, sent, userId: req.user.id, now });
  });
  const { member } = await myMembership(req.pool.id, req.user.id, now);
  res.json({ member });
});

// ผู้ดูแลลากคนเข้ากล่อง { to } · ตั้งอวตารแทนเจ้าตัวไม่ได้
router.post("/pools/:poolId/members/:memberId/move", requireLogin, requireAdmin, async (req, res) => {
  const memberId = parseId(req.params.memberId, "member");
  const input = checkInput(readJson(req));
  const to = input.oneOf("to", BOXES);
  input.done();
  const now = new Date();

  await withTransaction(async (conn) => {
    await lockPool(conn, req.pool.id);
    const target = await findActiveMember(conn, req.pool.id, memberId);
    await moveToBox(conn, { pool: req.pool, target, to, byAdmin: true, now });
  });
  const [row] = await findMembers(db, "m.id = ?", [memberId]);
  // ผู้ดูแลย้ายตัวเองได้ สิทธิ์การมองเห็นจึงต้องอ่านใหม่หลังย้าย
  const viewer = memberId === req.member.id ? rules.withRights(row, req.pool, now) : req.member;
  res.json({ member: rules.memberView(row, viewer, rules.isRevealed(req.pool, now)) });
});

// โปรไฟล์ของสมาชิก 1 คน + คะแนน (ถ้ามีสิทธิ์เห็น)
router.get("/pools/:poolId/members/:memberId", requireLogin, requireMember, async (req, res) => {
  const memberId = parseId(req.params.memberId, "member");
  const [target] = await findMembers(db, "m.id = ? AND m.pool_id = ?", [memberId, req.pool.id]);
  if (!target) throw memberNotFound();

  const revealed = rules.isRevealed(req.pool, new Date());
  let score = null;
  const visible = rules.canSeeScore(req.member, target, revealed);
  if (visible) score = await scoreOf(target.id);
  res.json({
    member: {
      ...rules.memberView(rules.withRights(target, req.pool, new Date()), req.member, revealed),
      contact1: target.contact1,
      contact2: target.contact2,
    },
    score,
    hidden: !visible,
  });
});

// เพิ่ม/ถอดสิทธิ์ผู้ดูแล (บทบาทพี่/น้องเปลี่ยนไม่ได้)
router.patch("/pools/:poolId/members/:memberId", requireLogin, requireAdmin, async (req, res) => {
  const memberId = parseId(req.params.memberId, "member");
  const input = checkInput(readJson(req));
  const isAdmin = input.boolean("isAdmin");
  input.onlyKeys("isAdmin"); // ส่งช่องอื่น เช่น role = ปฏิเสธ ไม่ใช่แค่เมิน
  input.done();

  await withTransaction(async (conn) => {
    await lockPool(conn, req.pool.id);
    const [target] = await findMembers(conn, "m.id = ? AND m.pool_id = ?", [memberId, req.pool.id]);
    if (!target) throw memberNotFound();
    if (isAdmin) await ensureAvatar(conn, req.pool.id, target);
    if (isAdmin === Boolean(target.isAdmin)) return;
    if (isAdmin && target.role === "JUNIOR") throw apiError(409, "JUNIOR_ADMIN", "น้องเทคเป็นผู้ดูแลบ้านไม่ได้");
    if (!isAdmin && (await otherAdmins(conn, req.pool.id, memberId)) === 0) {
      throw apiError(409, "LAST_ADMIN", "บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน");
    }
    await conn.query("UPDATE pool_members SET is_admin = ? WHERE id = ?", [isAdmin, memberId]);
  });
  const [row] = await findMembers(db, "m.id = ?", [memberId]);
  res.json({ member: rules.memberView(row, req.member, rules.isRevealed(req.pool, new Date())) });
});

// น้องของพี่คนนั้น
router.get("/pools/:poolId/members/:memberId/juniors", requireLogin, requireMember, async (req, res) => {
  const seniorId = parseId(req.params.memberId, "member");
  const revealed = rules.isRevealed(req.pool, new Date());
  if (!rules.canSeeJuniorsOf(req.member, revealed)) {
    throw apiError(403, "NOT_ALLOWED", "ยังไม่มีสิทธิ์ดูว่าพี่คนนี้ดูแลใคร");
  }
  const [senior] = await findMembers(db, "m.id = ? AND m.pool_id = ? AND m.role = 'SENIOR'", [seniorId, req.pool.id]);
  if (!senior) throw apiError(404, "SENIOR_NOT_FOUND", "ไม่พบพี่เทคคนนี้");

  const [pairs] = await db.query(
    `SELECT id, junior_id AS juniorId FROM pairings
      WHERE pool_id = ? AND senior_id = ? AND active_junior_id IS NOT NULL ORDER BY id`,
    [req.pool.id, seniorId],
  );
  const juniors = [];
  for (const pair of pairs) {
    const [junior] = await findMembers(db, "m.id = ?", [pair.juniorId]);
    juniors.push({ pairingId: pair.id, junior: rules.memberView(junior, req.member, revealed) });
  }
  res.json({ juniors });
});

module.exports = router;
module.exports.generateJoinCode = generateJoinCode;
