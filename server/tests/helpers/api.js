// ตัวช่วยของเทส HTTP: เปิดแอปจริงบนพอร์ตว่าง แล้วยิงด้วย fetch
// ต้องใช้ฐานข้อมูลของห้อง:  set -a && . ./.env.<room> && set +a && npm test
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// เทสลบข้อมูลทุกตาราง! ยอมรันเฉพาะฐานข้อมูลในเครื่องเท่านั้น
if (!["127.0.0.1", "localhost"].includes(process.env.DB_HOST)) {
  throw new Error("เทสรันกับฐานข้อมูลในเครื่องเท่านั้น: ตั้ง env จาก server/.env.<room> ก่อน");
}

const app = require("../../app.js");
export const { pool } = require("../../db.js");
// เทสต้องไม่มีทางส่งรูปขึ้น Vercel Blob จริง แม้เครื่องจะตั้ง token ไว้
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.BLOB_STORE_ID;
delete process.env.VERCEL_OIDC_TOKEN;
delete process.env.VERCEL;

const server = app.listen(0);
export const baseUrl = () => `http://127.0.0.1:${server.address().port}`;

export const sql = async (query, params) => (await pool.query(query, params))[0];

export async function resetDb() {
  const conn = await pool.getConnection();
  const [tables] = await conn.query("SHOW TABLES");
  await conn.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const row of tables) await conn.query(`TRUNCATE TABLE \`${Object.values(row)[0]}\``);
  await conn.query("SET FOREIGN_KEY_CHECKS = 1");
  conn.release();
}

export async function close() {
  server.close();
  await app.locals.sessionStore.close();
  await pool.end().catch(() => {});
}

// "browser" 1 ตัว: จำ cookie ให้เหมือนของจริง
export class Client {
  cookie = "";

  async request(method, path, { body, raw, headers = {} } = {}) {
    const payload = raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined;
    const res = await fetch(baseUrl() + path, {
      method,
      headers: {
        ...(payload === undefined ? {} : { "Content-Type": "application/json" }),
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...headers,
      },
      body: payload,
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) {
      const pair = setCookie.split(";")[0];
      this.cookie = pair.endsWith("=") ? "" : pair;
    }
    const text = await res.text();
    return { status: res.status, headers: res.headers, setCookie, body: text ? JSON.parse(text) : undefined };
  }

  get(path) {
    return this.request("GET", path);
  }
  post(path, body) {
    return this.request("POST", path, { body });
  }
  patch(path, body) {
    return this.request("PATCH", path, { body });
  }
  put(path, body) {
    return this.request("PUT", path, { body });
  }
  del(path) {
    return this.request("DELETE", path);
  }
}

// สมัครคนใหม่ → ได้ Client ที่ล็อกอินแล้ว + client.user
let counter = 0;
export async function signUp(overrides = {}) {
  counter += 1;
  const client = new Client();
  const res = await client.post("/api/auth/register", {
    email: `user${counter}.${Date.now()}@example.com`,
    password: "password123",
    realName: `ชื่อจริง ${counter}`,
    nickname: `เล่น${counter}`,
    ...overrides,
  });
  if (res.status !== 201) throw new Error(`สมัครไม่สำเร็จ: ${res.status} ${JSON.stringify(res.body)}`);
  client.user = res.body.user;
  return client;
}
