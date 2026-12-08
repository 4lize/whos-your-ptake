// ที่เก็บไฟล์รูป 2 แบบ เลือกจาก env · ส่วนอื่นของแอปรู้แค่ saveImage(bytes, type) → { url }
//  - ต่อ Blob แล้ว (มี BLOB_STORE_ID หรือ BLOB_READ_WRITE_TOKEN) → Vercel Blob (ของจริงบนคลาวด์)
//  - ไม่มี → โฟลเดอร์ server/.uploads ในเครื่อง (สำหรับพัฒนาและเทสเท่านั้น: ดิสก์ของ Vercel เขียนไม่ได้)
// ชื่อไฟล์สุ่มล้วน ไม่มีรหัสหรือชื่อคน: รูปอวตารต้องไม่บอกใบ้ว่าพี่คือใคร
const { randomBytes } = require("node:crypto");
const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");

// หาโฟลเดอร์จากที่ที่รันคำสั่ง (cwd) ไม่ใช้ __dirname: ตอนรันผ่านหน้าเว็บ Next รวมโค้ดนี้เป็นไฟล์ใหม่
// __dirname จึงไม่ใช่โฟลเดอร์ server จริง · รันใน server/ (npm start, npm test) หรือ web/ (npm run dev) ได้ที่เดียวกัน
const UPLOAD_DIR = path.join(process.cwd(), "..", "server", ".uploads");
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

// ไบต์ต้นไฟล์ (magic bytes) ต้องตรงกับชนิดที่บอกมา: หัว Content-Type ใครจะเขียนอะไรก็ได้
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const ascii = (bytes, from, to) => bytes.subarray(from, to).toString("latin1");
const MAGIC = {
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/png": (b) => b.subarray(0, 8).equals(PNG_SIGNATURE),
  "image/webp": (b) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP",
};
const looksLike = (bytes, type) => Object.hasOwn(MAGIC, type) && MAGIC[type](bytes);

// โหลด @vercel/blob เฉพาะตอนใช้จริง · แยกเป็น object ให้เทสสวมตัวปลอมแทนได้
const blob = { put: (...args) => require("@vercel/blob").put(...args) };

// ต่อ Blob แล้วหรือยัง: ตอนกด Connect ใน Vercel จะได้ค่าแบบใดแบบหนึ่ง
//  - แบบใหม่: BLOB_STORE_ID (รหัสของที่เก็บ ไม่ใช่ความลับ) แล้ว Vercel ยืนยันตัวให้เองตอนรัน (OIDC) ไม่มี token ให้หลุด
//  - แบบเดิม: BLOB_READ_WRITE_TOKEN (ความลับ)
// @vercel/blob หาค่าทั้งสองแบบเอง เราแค่ต้องรู้ว่าควรส่งไป Blob หรือเขียนดิสก์
const blobConnected = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);

// บน Vercel แต่ยังไม่ต่อ Blob = เก็บรูปไม่ได้ ต้องบอกตรง ๆ แทนที่จะพังตอนเขียนดิสก์
const storageAvailable = () => blobConnected() || !process.env.VERCEL;

async function saveImage(bytes, contentType) {
  const key = `img/${randomBytes(16).toString("hex")}.${EXTENSIONS[contentType]}`;
  if (blobConnected()) {
    const { url } = await blob.put(key, bytes, { access: "public", addRandomSuffix: true, contentType });
    return { url };
  }
  await mkdir(path.join(UPLOAD_DIR, "img"), { recursive: true });
  await writeFile(path.join(UPLOAD_DIR, key), bytes, { flag: "wx" });
  return { url: `/uploads/${key}` };
}

module.exports = { UPLOAD_DIR, EXTENSIONS, looksLike, storageAvailable, saveImage, blob };
