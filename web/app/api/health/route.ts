import { db } from "@/lib/db";

// GET /api/health — เช็กว่าเซิร์ฟเวอร์ + ฐานข้อมูลทำงาน (ใช้เช็กหลัง deploy)
// ฐานข้อมูลล่ม ยังตอบ 200 พร้อม db:false เพื่อให้เห็นว่า "แอปขึ้นแต่ DB ต่อไม่ได้"
export async function GET() {
  let dbOk = false;
  try {
    await db.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  return Response.json({ ok: true, db: dbOk });
}
