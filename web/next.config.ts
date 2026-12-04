import type { NextConfig } from "next";

// ตั้ง API_ORIGIN = ส่ง /api/* ทั้งหมดไปที่ backend Express ใน server/ (เช่น http://localhost:4000)
// ไม่ตั้ง = ใช้ backend เดิมใน app/api (ถอยกลับได้ทันที) · ค่านี้อ่านตอน start/build: เปลี่ยนแล้วต้องรันใหม่
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async rewrites() {
    return {
      // ต้องเป็น beforeFiles ไม่งั้น route ใน app/api ของเราเองจะชนะ
      beforeFiles: apiOrigin
        ? [
            { source: "/api/:path*", destination: `${apiOrigin}/api/:path*` },
            // รูปที่ server/ เก็บลงดิสก์ตอน dev (/uploads/...) · บน Vercel รูปเป็น URL เต็มของ Blob กฎนี้จึงไม่ถูกใช้
            { source: "/uploads/:path*", destination: `${apiOrigin}/uploads/:path*` },
          ]
        : [],
      afterFiles: [],
      fallback: [],
    };
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
