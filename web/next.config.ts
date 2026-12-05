import path from "node:path";
import type { NextConfig } from "next";

// หน้าเว็บกับ backend อยู่ใน deploy เดียวกัน: pages/api/[...path].js ดึงแอป Express จาก ../server มาตอบ /api/*
// จึงต้องบอก Next ว่าโฟลเดอร์บนสุดคือทั้ง repo (ไม่ใช่แค่ web/) ไม่งั้นมันไม่ยอมรวมไฟล์ใน server/ เข้าไปด้วย
const repoRoot = path.join(process.cwd(), "..");

const nextConfig: NextConfig = {
  outputFileTracingRoot: repoRoot,
  async rewrites() {
    return {
      // รูปที่ backend เก็บลงดิสก์ตอนพัฒนาในเครื่อง (/uploads/...) ให้ Express ตอบ
      // บน Vercel รูปเป็น URL เต็มของ Blob กฎนี้จึงไม่ถูกใช้
      beforeFiles: [{ source: "/uploads/:path*", destination: "/api/uploads/:path*" }],
      afterFiles: [],
      fallback: [],
    };
  },
  turbopack: {
    root: repoRoot,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
