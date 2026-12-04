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

export const db: PrismaClient = globalForPrisma.prisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

// service รับได้ทั้ง client ปกติและ transaction (tx) — ฟังก์ชันเดียวใช้ได้ทั้งสองแบบ
export type Db = PrismaClient | Prisma.TransactionClient;
