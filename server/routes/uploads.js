// อัปโหลดรูป: ส่งไฟล์ดิบมาเป็น body ได้ url กลับไป แล้วค่อยเอา url ไปบันทึกที่โปรไฟล์/โพสต์ฯลฯ
const express = require("express");
const { pool: db } = require("../db");
const { apiError, requireLogin } = require("../guards");
const storage = require("../storage");

const router = express.Router();

// เจ้าของ 2026-12-05: ไม่จำกัดจำนวนหรือขนาดเอง · แต่ express.raw ต้องมี limit (ค่าตั้งต้นแค่ 100 KB)
// จึงตั้งเท่าเพดาน body ต่อคำขอของ Vercel functions ซึ่งยังไงก็ส่งเกินนี้ไม่ได้
const MAX_BODY = "4.5mb";

const badImage = () => apiError(400, "BAD_IMAGE", "รองรับเฉพาะรูป JPG, PNG หรือ WebP");
const badImageUrl = () => apiError(400, "BAD_IMAGE_URL", "ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง");

// express.raw ให้ body เป็น Buffer เฉพาะ 3 ชนิดนี้ · ใหญ่เกินเปลี่ยนเป็น error ของเราเอง
const parseImage = express.raw({ type: Object.keys(storage.EXTENSIONS), limit: MAX_BODY });
const readImage = (req, res, next) =>
  parseImage(req, res, (error) =>
    next(error?.type === "entity.too.large" ? apiError(413, "IMAGE_TOO_LARGE", "รูปใหญ่เกิน 4.5 MB") : error),
  );

/**
 * ใช้ก่อนบันทึก url ลงที่ใดก็ตาม · ต้องเป็นรูปที่คนนี้อัปเอง
 * (ไม่รับ URL ข้างนอก: เจ้าของ URL จะรู้ว่าใครเปิดดู · ไม่รับรูปที่คนอื่นอัป)
 * ไฟล์เดียวใช้หลายที่ได้ (เจ้าของ 2026-12-05) · conn = ตัวต่อฐานข้อมูลของ transaction ที่เรียกอยู่ หรือ pool
 * คืน url ที่เก็บไว้จริง
 */
async function claimUpload(conn, userId, url) {
  const [[row]] = await conn.query("SELECT url FROM uploads WHERE url = ? AND user_id = ?", [url, userId]);
  if (!row) throw badImageUrl();
  return row.url;
}

// POST /api/uploads (body = ไฟล์รูป) → 201 { url }
router.post("/uploads", requireLogin, readImage, async (req, res) => {
  const type = (req.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || !storage.looksLike(bytes, type)) throw badImage();
  if (!storage.storageAvailable()) throw apiError(503, "UPLOAD_UNAVAILABLE", "ระบบอัปโหลดรูปยังไม่ได้ตั้งค่า");

  // เก็บไฟล์ก่อนแล้วค่อยบันทึกว่าใครอัป: เก็บไม่สำเร็จ = ไม่มีแถวค้างในฐานข้อมูล
  const { url } = await storage.saveImage(bytes, type);
  await db.query("INSERT INTO uploads (user_id, url, content_type, size, created_at) VALUES (?, ?, ?, ?, ?)", [
    req.user.id,
    url,
    type,
    bytes.length,
    new Date(),
  ]);
  res.status(201).json({ url });
});

module.exports = router;
module.exports.claimUpload = claimUpload;
