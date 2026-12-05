import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Prisma } from "@/lib/generated/prisma/client";

// Prisma client ตัวเดียวทั้งแอป
// - Prisma 7 ต่อฐานข้อมูลผ่าน "driver adapter" (ที่นี่ = pg ธรรมดา) ใช้ DATABASE_URL (pooled ตอนอยู่บน Neon)
// - เก็บไว้ใน globalThis เพื่อให้ `next dev` (hot reload) ไม่สร้าง client/connection ใหม่ทุกครั้งที่แก้โค้ด
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set");
  }
  const adapter = new PrismaPg({ connectionString });
  return new PrismaClient({ adapter });
}

function getClient(): PrismaClient {
  if (!globalForPrisma.prisma) globalForPrisma.prisma = createClient();
  return globalForPrisma.prisma;
}

// สร้าง client ตอนถูกใช้ครั้งแรกเท่านั้น (lazy) ไม่ใช่ตอน import ไฟล์
// เหตุผล: ตอนนี้ backend จริงคือ Express ใน server/ (ตั้ง API_ORIGIN แล้ว /api/* ทั้งหมดถูกส่งไปที่นั่น)
// route เดิมใน app/api จึงไม่ถูกเรียกเลย แต่ `next build` ยัง import ไฟล์เหล่านั้น
// ถ้าสร้าง client ตอน import จะ build ไม่ผ่านเมื่อไม่มี DATABASE_URL · ถอยกลับไปใช้ backend เดิม = ตั้ง DATABASE_URL แล้วทำงานเหมือนเดิมทุกอย่าง
export const db: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

// service รับได้ทั้ง client ปกติและ transaction (tx) — ฟังก์ชันเดียวใช้ได้ทั้งสองแบบ
export type Db = PrismaClient | Prisma.TransactionClient;
