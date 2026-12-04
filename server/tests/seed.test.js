// ข้อมูลเดโม: สร้างได้ ล็อกอินได้ ตรงกติกา รันซ้ำไม่พัง --reset ไม่แตะของคนอื่น
import { createRequire } from "node:module";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Client, close, resetDb, signUp, sql } from "./helpers/api.js";

const require = createRequire(import.meta.url);
const { seedDemo, demoEmail, DEMO_PASSWORD, RUNNING_POOL, REVEALED_POOL } = require("../seed.js");

let first;
beforeAll(async () => {
  await resetDb();
  first = await seedDemo();
});
afterAll(close);

async function loginAs(who) {
  const client = new Client();
  const res = await client.post("/api/auth/login", { email: demoEmail(who), password: DEMO_PASSWORD });
  expect(res.status).toBe(200);
  return client;
}
const poolsOf = async (client) =>
  Object.fromEntries((await client.get("/api/pools")).body.pools.map((p) => [p.pool.name, p]));

describe("ข้อมูลเดโม", () => {
  it("บ้านที่กำลังเล่น: 3 พี่ 5 น้อง 1 ผู้ชม · ฟ้า 48 แต้ม · แต้มไม่เกินเพดานต่อวัน", async () => {
    expect(first.skipped).toBe(false);
    const rows = await sql("SELECT role, COUNT(*) AS n FROM pool_members WHERE pool_id = ? GROUP BY role", [
      first.pools[0].poolId,
    ]);
    expect(Object.fromEntries(rows.map((r) => [r.role, r.n]))).toEqual({ SENIOR: 3, JUNIOR: 5, OBSERVER: 1 });
    const fah = await loginAs("fah");
    const { pool } = (await poolsOf(fah))[RUNNING_POOL];
    expect((await fah.get(`/api/pools/${pool.id}/karma/me`)).body.total).toBe(48);
    const over = await sql(
      "SELECT member_id FROM karma_events WHERE type = 'MESSAGE' GROUP BY member_id, day_key HAVING COUNT(*) > 10",
    );
    expect(over).toEqual([]);
  });

  it("แชท: น้องไม่เห็นป้ายสวมรอย คนสวมรอยไม่เห็นกระซิบ เจ้าของเห็นทั้งสอง", async () => {
    const fah = await loginAs("fah");
    const { pool } = (await poolsOf(fah))[RUNNING_POOL];
    const [room] = (await fah.get(`/api/pools/${pool.id}/rooms`)).body.rooms;
    const read = async (client) => JSON.stringify((await client.get(`/api/rooms/${room.id}/messages`)).body.messages);
    expect(await read(fah)).not.toContain("impersonatedBy");
    expect(await read(await loginAs("ploy"))).not.toContain("ขอกระซิบ");
    const owner = await read(await loginAs("mew"));
    expect(owner).toContain("impersonatedBy");
    expect(owner).toContain("ขอกระซิบ");
  });

  it("บ้านที่เฉลยแล้ว: คู่ คำทายถูก/ผิด และใครสวมรอย", async () => {
    const noey = await loginAs("noey");
    const { pool } = (await poolsOf(noey))[REVEALED_POOL];
    const body = (await noey.get(`/api/pools/${pool.id}/reveal`)).body;
    expect(body.pairs.map((p) => p.guess.correct).sort()).toEqual([false, true]);
    expect(body.impersonations.map((i) => i.messageCount)).toEqual([2]);
  });

  it("รันซ้ำไม่เปลี่ยนอะไร · --reset สร้างบ้านเดโมใหม่ ของคนอื่นยังอยู่", async () => {
    const other = await signUp();
    const mine = (await other.post("/api/pools", {
      name: "บ้านของคนอื่น",
      startAt: new Date().toISOString(),
      endAt: new Date(Date.now() + 86_400_000).toISOString(),
    })).body.pool;
    const count = async () => (await sql("SELECT COUNT(*) AS n FROM messages"))[0].n;
    const before = await count();
    expect(await seedDemo()).toEqual({ skipped: true });
    expect(await count()).toBe(before);

    const again = await seedDemo({ reset: true });
    expect(again.pools.map((p) => p.poolId)).not.toContain(first.pools[0].poolId);
    expect(await count()).toBe(before);
    expect((await sql("SELECT COUNT(*) AS n FROM pools"))[0].n).toBe(3);
    expect((await other.get(`/api/pools/${mine.id}`)).status).toBe(200);
  });
});
