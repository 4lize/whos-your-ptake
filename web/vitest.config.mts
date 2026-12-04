import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname) } },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup.ts"],
    // ทุกไฟล์ใช้ฐานข้อมูลเดียวกัน → รันทีละไฟล์ กันล้างข้อมูลทับกัน
    fileParallelism: false,
  },
});
