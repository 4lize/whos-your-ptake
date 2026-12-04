import "dotenv/config";

// ค่าเริ่มต้นสำหรับ test ถ้าไม่มีใน .env (ไม่ใช่ความลับ — ใช้เฉพาะตอนรัน test)
process.env.SESSION_SECRET ||= "test-only-secret-test-only-secret-1234";
