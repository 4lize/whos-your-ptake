// จุดเริ่มของ backend: ตั้งค่า Express → session → routes → ตัวจัดการ error (อ่านบนลงล่างได้เลย)
require("dotenv").config({ quiet: true }); // โหลดค่าจาก .env ก่อนใช้ package อื่น

const express = require("express");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session); // เก็บ session ลง MySQL
const { pool } = require("./db");
const { ApiError } = require("./guards");
const { UPLOAD_DIR } = require("./storage");

// ไม่มีความลับไว้เซ็น cookie หรือสั้นเกินไป = ไม่ให้เปิดเซิร์ฟเวอร์
if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 32) {
  throw new Error("SESSION_SECRET ต้องมี และยาวอย่างน้อย 32 ตัว");
}

const app = express();
// บน Vercel HTTPS จบที่ proxy แล้วส่งต่อมาเป็น HTTP: เชื่อ proxy 1 ชั้น ไม่งั้นคุกกี้ secure ไม่ถูกส่ง
app.set("trust proxy", 1);
app.set("etag", false); // ข้อมูลแชท/คะแนนต้องสดเสมอ ไม่ตอบ 304
app.disable("x-powered-by");

// บอกว่าใครเป็นคนตอบ (ไว้เช็กว่า /api มาถึง Express จริง)
app.use((req, res, next) => {
  res.set("X-Backend", "express");
  res.set("Cache-Control", "no-store"); // ข้อมูลส่วนตัว: ห้าม proxy หรือ browser เก็บไว้ตอบคนอื่น
  next();
});

// เช็กว่าเซิร์ฟเวอร์ + ฐานข้อมูลทำงาน (ฐานล่มยังตอบ 200 พร้อม db:false) · อยู่ก่อน session
app.get("/api/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: true });
  } catch (error) {
    // บอกแค่รหัสสาเหตุ (เช่น ECONNREFUSED, ER_ACCESS_DENIED_ERROR) ไม่บอก host/user/รหัสผ่าน
    // ข้อความเต็มไปอยู่ใน log ของ Vercel (Runtime Logs) ซึ่งเห็นเฉพาะเจ้าของโปรเจกต์
    console.error("health: database error", error.code, error.message);
    res.json({ ok: true, db: false, dbError: error.code || "UNKNOWN" });
  }
});

// รูปที่อัปไว้ในเครื่อง (ตอนไม่ได้ต่อ Vercel Blob) · เปิดดูได้โดยไม่ล็อกอินเหมือน Blob: ชื่อไฟล์สุ่มเดาไม่ได้
// /api/uploads/... = ทางเดียวกันเมื่อรันผ่านหน้าเว็บ (Next ส่ง /uploads/* ต่อมาเป็น /api/uploads/*) · อัปโหลดเป็น POST จึงไม่ชนกัน
const serveUploads = express.static(UPLOAD_DIR, { index: false, setHeaders: (res) => res.set("X-Content-Type-Options", "nosniff") });
app.use("/uploads", serveUploads);
app.use("/api/uploads", serveUploads);

// รับ body เป็นข้อความ แล้วค่อยแปลง JSON ใน route (guards.readJson) หลังตรวจล็อกอินแล้ว
// ยกเว้นอัปโหลดรูป: เป็นไฟล์ดิบ ใหญ่กว่า 100kb ได้ route อ่านเอง (routes/uploads.js)
app.use(express.text({ type: (req) => !(req.method === "POST" && req.path === "/api/uploads"), limit: "100kb" }));

// เก็บ session ลงตาราง sessions (อยู่ใน schema.sql) browser ถือแค่เลขบัตรใน cookie
// disableTouch: ไม่ต้องเขียนฐานข้อมูลทุกครั้งที่หน้าแชทดึงข้อความ (อายุนับจากตอนล็อกอิน)
// createDatabaseTable: false = ไม่ให้ library อ่านไฟล์มาสร้างตารางตอนเปิดเซิร์ฟเวอร์ (บน Vercel อาจหาไฟล์ไม่เจอ)
const sessionStore = new MySQLStore({ disableTouch: true, createDatabaseTable: false }, pool);
app.use(
  session({
    name: "session",
    store: sessionStore,
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true, // JavaScript ในหน้าเว็บอ่านไม่ได้
      sameSite: "lax", // เว็บอื่นยิง POST พร้อม cookie ของเราไม่ได้
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60 * 1000, // 7 วัน
    },
  }),
);

app.use("/api", require("./routes/auth"));
app.use("/api", require("./routes/uploads"));
app.use("/api", require("./routes/pools"));
app.use("/api", require("./routes/pairing"));
app.use("/api", require("./routes/impersonation"));
app.use("/api", require("./routes/chat"));
app.use("/api", require("./routes/posts"));
app.use("/api", require("./routes/missions"));
app.use("/api", require("./routes/karma"));

// ทดลอง: ตอบเลข 1 กลับไป
app.get("/api/one", (req, res) => {
  res.json({ answer: 1 });
});

app.use((req, res) => {
  res.status(404).json({ error: { code: "NOT_FOUND", message: "ไม่พบข้อมูล" } });
});

// ตัวจัดการ error ตัวเดียวของทั้งแอป (Express 5 ส่ง error จาก async route มาที่นี่เอง)
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const send = (status, code, message, details) =>
    res.status(status).json({ error: { code, message, ...(details === undefined ? {} : { details }) } });

  if (error instanceof ApiError) return send(error.status, error.code, error.message, error.details);
  // ชน unique key = มีคนทำไปก่อนแล้ว · deadlock = กดพร้อมกันพอดี
  if (["ER_DUP_ENTRY", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(error.code)) {
    return send(409, "CONFLICT", "ข้อมูลซ้ำหรือถูกใช้ไปแล้ว");
  }
  // error จากตัวอ่าน body ของ Express
  if (error.type === "entity.too.large") return send(413, "PAYLOAD_TOO_LARGE", "ข้อมูลใหญ่เกินไป");
  if (error.status >= 400 && error.status < 500) return send(400, "INVALID_JSON", "body ต้องเป็น JSON");

  console.error("[api] unhandled error:", error.message); // ห้าม log body หรือรหัสผ่าน
  return send(500, "INTERNAL", "เกิดข้อผิดพลาดภายในระบบ");
});

app.locals.sessionStore = sessionStore; // ให้เทสปิดตัวจับเวลาของ store ได้

// รันด้วย node app.js = เปิดพอร์ตเอง · ถูก Vercel (หรือเทส) require = ใช้ module.exports
if (require.main === module) {
  const port = Number(process.env.PORT) || 4000;
  app.listen(port, () => console.log(`Backend (Express) รันที่ http://localhost:${port}`));
}

module.exports = app;
