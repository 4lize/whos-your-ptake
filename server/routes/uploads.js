// อัปโหลดรูป: ส่งไฟล์ดิบมาเป็น body ได้ url กลับไป แล้วค่อยเอา url ไปบันทึกที่โปรไฟล์/โพสต์ฯลฯ
const express = require("express");
const { pool: db, withTransaction } = require("../db");
const { apiError, requireLogin } = require("../guards");
const storage = require("../storage");

const router = express.Router();

const MAX_BYTES = 2 * 1024 * 1024;
const DAILY_LIMIT = 30; // ต่อคน ต่อ 24 ชม. กันคนถมที่เก็บรูป

const badImage = () => apiError(400, "BAD_IMAGE", "รองรับเฉพาะรูป JPG, PNG หรือ WebP");
const badImageUrl = () => apiError(400, "BAD_IMAGE_URL", "ใช้ได้เฉพาะรูปที่คุณอัปโหลดเอง และรูป 1 ไฟล์ใช้ได้ที่เดียว");

// express.raw ให้ body เป็น Buffer เฉพาะ 3 ชนิดนี้ · ใหญ่เกินเปลี่ยนเป็น error ของเราเอง
const parseImage = express.raw({ type: Object.keys(storage.EXTENSIONS), limit: MAX_BYTES });
const readImage = (req, res, next) =>
  parseImage(req, res, (error) =>
    next(error?.type === "entity.too.large" ? apiError(413, "IMAGE_TOO_LARGE", "รูปใหญ่เกิน 2 MB") : error),
  );

/**
 * ใช้ก่อนบันทึก url ลงที่ใดก็ตาม (ต้องอยู่ใน transaction)
 * ต้องเป็นรูปที่คนนี้อัปเอง (ไม่รับ URL ข้างนอก: เจ้าของ URL จะรู้ว่าใครเปิดดู)
 * และรูป 1 ไฟล์ใช้ได้ที่เดียว (slot) ไม่งั้นพี่ที่ใช้ไฟล์เดียวกันเป็นรูปจริงกับรูปอวตาร น้องรู้ตัวทันที
 * slot = "PHOTO" | "AVATAR" | "POST" | "HINT" · คืน url ที่เก็บไว้จริง
 */
async function claimUpload(conn, userId, url, slot) {
  const [[row]] = await conn.query(
    "SELECT id, url, used_as AS usedAs FROM uploads WHERE url = ? AND user_id = ? FOR UPDATE",
    [url, userId],
  );
  if (!row || (row.usedAs && row.usedAs !== slot)) throw badImageUrl();
  await conn.query("UPDATE uploads SET used_as = ? WHERE id = ?", [slot, row.id]);
  return row.url;
}

// POST /api/uploads (body = ไฟล์รูป) → 201 { url }
router.post("/uploads", requireLogin, readImage, async (req, res) => {
  const type = (req.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const bytes = req.body;
  if (!Buffer.isBuffer(bytes) || !storage.looksLike(bytes, type)) throw badImage();
  if (!storage.storageAvailable()) throw apiError(503, "UPLOAD_UNAVAILABLE", "ระบบอัปโหลดรูปยังไม่ได้ตั้งค่า");
  const userId = req.user.id;
  const now = new Date();

  // จองแถวก่อนเก็บไฟล์: ล็อกแถวผู้ใช้ให้กดพร้อมกันเข้าคิว จึงเกินโควตาไม่ได้
  const uploadId = await withTransaction(async (conn) => {
    await conn.query("SELECT id FROM users WHERE id = ? FOR UPDATE", [userId]);
    const [[{ used }]] = await conn.query(
      "SELECT COUNT(*) AS used FROM uploads WHERE user_id = ? AND created_at > ?",
      [userId, new Date(now.getTime() - 24 * 3_600_000)],
    );
    if (used >= DAILY_LIMIT) {
      throw apiError(429, "UPLOAD_LIMIT", `อัปโหลดได้ไม่เกิน ${DAILY_LIMIT} รูปใน 24 ชม. ลองใหม่ภายหลัง`);
    }
    const [row] = await conn.query(
      "INSERT INTO uploads (user_id, content_type, size, created_at) VALUES (?, ?, ?, ?)",
      [userId, type, bytes.length, now],
    );
    return row.insertId;
  });

  // เก็บไฟล์นอก transaction (ใช้เน็ตและช้า) · เก็บไม่สำเร็จก็คืนโควตา
  let url;
  try {
    ({ url } = await storage.saveImage(bytes, type));
  } catch (error) {
    await db.query("DELETE FROM uploads WHERE id = ?", [uploadId]);
    throw error;
  }
  await db.query("UPDATE uploads SET url = ? WHERE id = ?", [url, uploadId]);
  res.status(201).json({ url });
});

module.exports = router;
module.exports.claimUpload = claimUpload;
