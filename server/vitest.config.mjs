import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.js"],
    environment: "node",
    // ทุกไฟล์ใช้ฐานข้อมูลเดียวกัน → รันทีละไฟล์ กันล้างข้อมูลทับกัน
    fileParallelism: false,
  },
});
