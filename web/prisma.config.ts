import { defineConfig } from "prisma/config";
import "dotenv/config";

// Prisma CLI (migrate / studio / seed) อ่านการตั้งค่าจากไฟล์นี้
// migrate ต้องต่อตรง (unpooled) — ถ้าไม่มีให้ใช้ DATABASE_URL
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL ?? "",
  },
});
