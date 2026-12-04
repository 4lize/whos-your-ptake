// ฐานข้อมูล MariaDB ส่วนตัวของแต่ละ "ห้อง" สำหรับพัฒนา/ทดสอบในเครื่อง
// ใช้โปรแกรม MariaDB ของ XAMPP แต่เก็บข้อมูลใน server/.db/<room>/ ของเราเอง
// → ไม่แตะข้อมูลของ XAMPP (เช่นของ MEEKHONG) และไม่ต้องใช้ sudo
//
//   node scripts/room-db.mjs <room> start   สร้าง (ครั้งแรก) + เปิด + สร้างตาราง + เขียน .env.<room>
//   node scripts/room-db.mjs <room> stop    ปิด (ข้อมูลยังอยู่)
//   node scripts/room-db.mjs <room> reset   ล้างตารางทั้งหมดแล้วสร้างใหม่ (ใช้ตอน schema เปลี่ยน)
// พอร์ตตั้งต้น 3307 เปลี่ยนด้วย ROOM_DB_PORT=...
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import mysql from "mysql2/promise";

const XAMPP = process.env.XAMPP_HOME || "/Applications/XAMPP/xamppfiles";
const server = path.resolve(import.meta.dirname, "..");
const [room, command] = process.argv.slice(2);

if (!/^[a-z0-9-]+$/.test(room || "") || !["start", "stop", "reset"].includes(command)) {
  console.error("วิธีใช้: node scripts/room-db.mjs <room> start|stop|reset");
  process.exit(1);
}

const dir = path.join(server, ".db", room);
const dataDir = path.join(dir, "data");
const socket = path.join(dir, "mysql.sock");
const pidFile = path.join(dir, "mysqld.pid");
const logFile = path.join(dir, "mysqld.log");
const envFile = path.join(server, `.env.${room}`);
const database = `ptake_${room.replaceAll("-", "_")}`;

const oldEnv = existsSync(envFile) ? readFileSync(envFile, "utf8") : "";
const envValue = (key) => oldEnv.match(new RegExp(`^${key}=(.*)$`, "m"))?.[1];
const port = Number(process.env.ROOM_DB_PORT || envValue("DB_PORT") || 3307);

const connect = (extra = {}) =>
  mysql.createConnection({ host: "127.0.0.1", port, user: "root", ...extra });

async function isUp() {
  try {
    const conn = await connect();
    const [[row]] = await conn.query("SELECT @@datadir AS datadir");
    await conn.end();
    // พอร์ตนี้ต้องเป็นฐานของเราเอง ไม่ใช่ MySQL ตัวอื่นที่เปิดค้างอยู่
    if (path.resolve(row.datadir) !== dataDir) {
      throw Object.assign(new Error(`พอร์ต ${port} มีฐานข้อมูลอื่นใช้อยู่ (${row.datadir})`), { fatal: true });
    }
    return true;
  } catch (error) {
    if (error.fatal && !error.code) throw error;
    return false;
  }
}

async function start() {
  mkdirSync(dir, { recursive: true });
  if (!existsSync(path.join(dataDir, "mysql"))) {
    const init = spawnSync(
      path.join(XAMPP, "bin/mariadb-install-db"),
      ["--no-defaults", `--basedir=${XAMPP}`, `--datadir=${dataDir}`, "--auth-root-authentication-method=normal", "--skip-test-db"],
      { encoding: "utf8" },
    );
    if (init.status !== 0) throw new Error(`mariadb-install-db ล้มเหลว\n${init.stdout}\n${init.stderr}`);
  }

  if (!(await isUp())) {
    const child = spawn(
      path.join(XAMPP, "sbin/mariadbd"),
      [
        "--no-defaults",
        `--basedir=${XAMPP}`,
        `--datadir=${dataDir}`,
        `--port=${port}`,
        "--bind-address=127.0.0.1", // รับเฉพาะเครื่องนี้ (root ไม่มีรหัส จึงห้ามเปิดออกเครือข่าย)
        `--socket=${socket}`,
        `--pid-file=${pidFile}`,
        `--log-error=${logFile}`,
        "--default-time-zone=+00:00",
        "--character-set-server=utf8mb4",
        "--collation-server=utf8mb4_bin",
      ],
      { detached: true, stdio: "ignore" },
    );
    child.unref();
    for (let i = 0; i < 100 && !(await isUp()); i++) await new Promise((r) => setTimeout(r, 200));
    if (!(await isUp())) throw new Error(`เปิดฐานข้อมูลไม่สำเร็จ ดู ${logFile}`);
  }
}

async function applySchema({ drop }) {
  const conn = await connect({ multipleStatements: true });
  if (drop) await conn.query(`DROP DATABASE IF EXISTS \`${database}\``);
  await conn.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_bin`);
  await conn.query(`USE \`${database}\``);
  await conn.query(readFileSync(path.join(server, "schema.sql"), "utf8"));
  await conn.end();
}

function writeEnv() {
  const secret = envValue("SESSION_SECRET") || randomBytes(32).toString("hex");
  writeFileSync(
    envFile,
    [
      "DB_HOST=127.0.0.1",
      `DB_PORT=${port}`,
      "DB_USER=root",
      "DB_PASSWORD=",
      `DB_NAME=${database}`,
      "DB_SSL=false",
      `SESSION_SECRET=${secret}`,
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
}

async function stop() {
  if (!(await isUp())) return console.log(`ฐานข้อมูลของ ${room} ปิดอยู่แล้ว`);
  process.kill(Number(readFileSync(pidFile, "utf8").trim()), "SIGTERM");
  for (let i = 0; i < 100 && existsSync(pidFile); i++) await new Promise((r) => setTimeout(r, 200));
  console.log(`ปิดฐานข้อมูลของ ${room} แล้ว`);
}

if (command === "stop") {
  await stop();
} else {
  await start();
  await applySchema({ drop: command === "reset" });
  writeEnv();
  console.log(`ฐานข้อมูล ${database} พร้อมที่ 127.0.0.1:${port} · ค่าต่ออยู่ใน server/.env.${room}`);
}
