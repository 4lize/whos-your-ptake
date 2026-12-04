// ต่อฐานข้อมูล: pool ตัวเดียวใช้ทั้งแอป (ค่าตั้งแบบเดียวกับ MEEKHONG)
const mysql = require("mysql2/promise");

const pool = mysql.createPool({
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // TiDB บนคลาวด์บังคับเข้ารหัส (TLS) ส่วนในเครื่องไม่ต้อง: เปิดเฉพาะเมื่อมี DB_SSL=true
  ssl: process.env.DB_SSL === "true" ? { minVersion: "TLSv1.2" } : undefined,
  waitForConnections: true,
  connectionLimit: 5, // บน Vercel แต่ละ instance มี pool ของตัวเอง ใช้ไม่กี่เส้นก็พอ
  maxIdle: 2,
  idleTimeout: 60000, // ปิดเส้นที่ว่างก่อนที่ TiDB จะตัดเอง
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "Z", // Date ใน JS <-> DATETIME ในตาราง เป็นเวลา UTC เสมอ ไม่ขึ้นกับเครื่อง
  decimalNumbers: true, // SUM() คืนเป็นตัวเลข ไม่ใช่ข้อความ
});

// ให้ CURRENT_TIMESTAMP ฝั่งฐานข้อมูลเป็น UTC ด้วย (เครื่องเราตั้งเวลาไทย ถ้าไม่สั่งจะบันทึกเกินไป 7 ชม.)
pool.pool.on("connection", (conn) => conn.query("SET time_zone = '+00:00'"));

/**
 * ทำหลายคำสั่งเป็นก้อนเดียว: สำเร็จทั้งหมด หรือไม่เกิดอะไรเลย
 * ใช้ conn (ไม่ใช่ pool) ข้างใน fn เสมอ — pool จะหยิบเส้นอื่นซึ่งอยู่นอก transaction
 * READ COMMITTED: หลังรอคิวล็อก (FOR UPDATE) แล้วอ่านซ้ำ ต้องเห็นข้อมูลล่าสุดที่คนก่อนหน้าบันทึก
 */
async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET TRANSACTION ISOLATION LEVEL READ COMMITTED");
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

module.exports = { pool, withTransaction };
