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

  // เคสด้านล่างรันต่อจาก --reset → ข้อมูลเดโมสดใหม่
  it("ทุกบัญชีเดโมล็อกอินได้ · น้องทั้ง 5 มีคู่ · ชื่ออวตารไม่ตรงชื่อจริงใคร · ข้อความในห้องเรียงตามเวลา", async () => {
    for (const who of ["ton", "mew", "ploy", "fah", "boss", "noey", "kwang", "sun", "fon"]) await loginAs(who);
    const [paired] = await sql(
      "SELECT COUNT(*) AS n FROM pairings p JOIN pools o ON o.id = p.pool_id WHERE o.name = ? AND p.active_junior_id IS NOT NULL",
      [RUNNING_POOL],
    );
    expect(paired.n).toBe(5);
    const leaked = await sql(
      "SELECT m.id FROM pool_members m JOIN users u ON m.avatar_name = u.real_name OR m.avatar_name = u.nickname",
    );
    expect(leaked).toEqual([]);
    const messages = await sql("SELECT room_id AS room, created_at AS at, grant_id AS g, is_whisper AS w FROM messages ORDER BY room_id, id");
    messages.forEach((m, i) => {
      if (i > 0 && messages[i - 1].room === m.room) expect(m.at >= messages[i - 1].at).toBe(true);
    });
    expect(messages.filter((m) => m.g && m.w)).toEqual([]);
  });

  it("สิทธิ์สวมรอยและภารกิจครบทุกสถานะ · น้องไม่เห็นภารกิจ", async () => {
    const statuses = async (who) => {
      const client = await loginAs(who);
      const { pool } = (await poolsOf(client))[RUNNING_POOL];
      return (await client.get(`/api/pools/${pool.id}/grants`)).body.grants.map((g) => g.status).sort();
    };
    expect(await statuses("ploy")).toEqual(["ACTIVE", "PENDING"]);
    expect(await statuses("ton")).toEqual(["EXPIRED", "PENDING"]);

    const fah = await loginAs("fah");
    const { pool } = (await poolsOf(fah))[RUNNING_POOL];
    const missions = await sql(
      "SELECT m.status FROM missions m JOIN posts p ON p.id = m.post_id WHERE p.pool_id = ? ORDER BY m.status",
      [pool.id],
    );
    expect(missions.map((m) => m.status).sort()).toEqual(["ACCEPTED", "CANCELLED", "CONFIRMED", "OPEN", "SUBMITTED"]);
    expect((await fah.get(`/api/pools/${pool.id}/missions`)).status).toBe(404);
    const feed = (await fah.get(`/api/pools/${pool.id}/posts`)).body.posts;
    expect(new Set(feed.map((p) => p.kind))).toEqual(new Set(["NORMAL"]));
  });

  it("จังหวะสาธิตสด: ฟ้ามี 48 แต้ม ส่ง 2 ข้อความแล้วคำใบ้ข้อ 1 ปลดล็อก", async () => {
    const fah = await loginAs("fah");
    const { pool } = (await poolsOf(fah))[RUNNING_POOL];
    const hints = async () => (await fah.get(`/api/pools/${pool.id}/hints`)).body;
    const before = await hints();
    expect(before.score).toBe(48);
    expect(before.hints[0]).toMatchObject({ level: 1, written: true, unlocked: false });
    expect(before.hints[0].body ?? null).toBeNull();

    const [room] = (await fah.get(`/api/pools/${pool.id}/rooms`)).body.rooms;
    for (const body of ["หนึ่ง", "สอง"]) {
      expect((await fah.post(`/api/rooms/${room.id}/messages`, { body })).status).toBe(201);
    }
    const after = await hints();
    expect(after.score).toBe(50);
    expect(after.hints[0]).toMatchObject({ unlocked: true, body: expect.any(String) });
  });

  it("ทุกความสนใจในเดโมมีการ์ดในห้องตัวจริง · ต้นกดตอบรับมิวจากการ์ดได้", async () => {
    const [counts] = await sql(
      `SELECT (SELECT COUNT(*) FROM mission_interests) AS interests,
              (SELECT COUNT(*) FROM messages WHERE kind = 'MISSION_CARD') AS cards`,
    );
    expect(counts.cards).toBe(counts.interests);

    const ton = await loginAs("ton");
    const { pool } = (await poolsOf(ton))[RUNNING_POOL];
    const rooms = (await ton.get(`/api/pools/${pool.id}/rooms`)).body.rooms.filter((r) => r.type === "DIRECT");
    const cards = [];
    for (const room of rooms) {
      cards.push(...(await ton.get(`/api/rooms/${room.id}/messages`)).body.messages.filter((m) => m.card));
    }
    const water = cards.find((m) => m.card.title === "ฝากน้ำเย็นให้น้องซัน");
    expect(water.card).toMatchObject({ status: "OPEN", canAccept: true });
    const res = await ton.post(`/api/missions/${water.card.missionId}/accept`, { doerId: water.card.acceptDoerId });
    expect(res.body.mission.status).toBe("ACCEPTED");
  });
});
