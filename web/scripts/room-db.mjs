#!/usr/bin/env node
// ฐานข้อมูลในเครื่องแยกต่อห้อง (prisma dev) — แต่ละห้องมี Postgres ของตัวเอง ไม่ชนกันตอนรัน test
// ใช้:  node scripts/room-db.mjs <room> [start|stop|status]
//   start  : เปิดเซิร์ฟเวอร์ (ถ้ายังไม่เปิด) + apply migration + เขียน web/.env.<room> (git-ignored)
//   stop   : ปิดเซิร์ฟเวอร์ (ข้อมูลยังอยู่)
// แล้วรันคำสั่งของห้องตัวเองด้วยค่าชุดนั้น เช่น
//   cd web && set -a && . ./.env.backend-2 && set +a && npm test
// (ตัวแปรที่ตั้งใน shell ชนะไฟล์ .env เสมอ ทั้ง Next, Vitest และ Prisma CLI)
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const [room, cmd = "start"] = process.argv.slice(2);
if (!room) {
  console.error("usage: node scripts/room-db.mjs <room> [start|stop|status]");
  process.exit(1);
}
const serverName = room === "backend-1" ? "whos-your-ptake" : `whos-your-ptake-${room}`;
const envFile = `.env.${room}`;

if (cmd === "stop") {
  spawnSync("npx", ["prisma", "dev", "stop", serverName], { stdio: "inherit" });
  process.exit(0);
}
if (cmd === "status") {
  spawnSync("npx", ["prisma", "dev", "ls"], { stdio: "inherit" });
  process.exit(0);
}

// start — พอร์ตเลือกให้อัตโนมัติ (จำไว้ต่อชื่อเซิร์ฟเวอร์) เราอ่าน URL ที่มันพิมพ์ออกมา
const r = spawnSync("npx", ["prisma", "dev", "--name", serverName, "--detach"], { encoding: "utf8" });
const m = /postgres:\/\/[^\s]+/.exec(r.stdout ?? "");
if (r.status !== 0 || !m) {
  console.error(r.stdout, r.stderr);
  process.exit(r.status || 1);
}
const url = m[0].trim();
let envText = "";
if (existsSync(envFile)) envText = readFileSync(envFile, "utf8");
const secret = /^SESSION_SECRET=.*$/m.exec(envText)?.[0] ?? `SESSION_SECRET="${cryptoSecret()}"`;
writeFileSync(
  envFile,
  `# สร้างโดย scripts/room-db.mjs (git-ignored) — ฐานข้อมูลของห้อง ${room}\nDATABASE_URL="${url}"\nDATABASE_URL_UNPOOLED="${url}"\n${secret}\n`,
);
const mig = spawnSync("npx", ["prisma", "migrate", "deploy"], {
  stdio: "inherit",
  env: { ...process.env, DATABASE_URL: url, DATABASE_URL_UNPOOLED: url },
});
if (mig.status === 0) console.log(`\nok: ${room} database ready → web/${envFile}`);
process.exit(mig.status ?? 0);

function cryptoSecret() {
  return Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(36))).toString("base64");
}
