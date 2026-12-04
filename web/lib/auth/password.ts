import bcrypt from "bcryptjs";

// รหัสผ่าน: เก็บเฉพาะ hash (bcrypt) — bcryptjs เป็น JS ล้วน ไม่ต้อง compile บน Vercel
// cost 10 = ~70ms ต่อครั้ง ช้าพอให้เดารหัสยาก เร็วพอสำหรับเดโม
const ROUNDS = 10;

export function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, ROUNDS);
}

export function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

// hash ปลอมไว้เทียบเวลาอีเมลไม่มีในระบบ (กันเดาอีเมลจากความเร็วในการตอบ) — สร้างครั้งแรกที่ใช้
let dummy: string | undefined;
export function dummyHash(): string {
  return (dummy ??= bcrypt.hashSync("not-a-real-password", ROUNDS));
}
