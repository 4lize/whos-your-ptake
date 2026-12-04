// คะแนนของฉัน / กระดานอันดับ / คำใบ้ / ทายพี่เทค
import { describe, it, expect, afterAll } from "vitest";
import { hintsResponseSchema, putHintResponseSchema } from "../../web/lib/contracts/hints";
import { getGuessResponseSchema, putGuessResponseSchema } from "../../web/lib/contracts/guess";
import { karmaMeResponseSchema, leaderboardResponseSchema } from "../../web/lib/contracts/karma";
import { Client, close, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, pair, startPool, pairUpIdle } from "./helpers/world.js";

afterAll(close);

let source = 0;
// ใส่แต้มตรงๆ (type MESSAGE, source ไม่ซ้ำ)
async function give(world, client, points, { when = new Date(), type = "MESSAGE" } = {}) {
  source += 1;
  await sql(
    `INSERT INTO karma_events (pool_id, member_id, type, points, source_id, day_key, created_at)
     VALUES (?, ?, ?, ?, ?, '2000-01-01', ?)`,
    [world.id, client.member.id, type, points, 1_000_000 + source, when],
  );
}
const reveal = (world) => sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);

async function observer(world) {
  const client = await join(world.id, world.codes.junior, await signUp());
  await sql("UPDATE pool_members SET role = 'OBSERVER' WHERE id = ?", [client.member.id]);
  return client;
}

describe("GET karma/me", () => {
  const get = (client, world) => client.get(`/api/pools/${world.id}/karma/me`);

  it("คะแนนรวม + เพดานวันนี้ตามบทบาท + ประวัติล่าสุดเรียงตามเวลา (สูงสุด 20)", async () => {
    const world = await makeWorld();
    await startPool(world.id);
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    await senior.post(`/api/pools/${world.id}/posts`, { kind: "NORMAL", body: "x" });
    await give(world, senior, 7, { when: new Date(Date.now() - 86_400_000 * 3) });

    const body = karmaMeResponseSchema.parse((await get(senior, world)).body);
    expect(body.total).toBe(9);
    expect(body.today.POST).toEqual({ used: 1, cap: 3, points: 2 });
    expect(Object.keys(body.today)).toHaveLength(6);
    expect(body.recent.map((e) => e.points)).toEqual([2, 7]);
    expect(Object.keys((await get(junior, world)).body.today)).toEqual(["MESSAGE", "POST"]);

    for (let i = 0; i < 25; i++) await give(world, senior, 1);
    expect((await get(senior, world)).body.recent).toHaveLength(20);
    const watcherKarma = (await get(await observer(world), world)).body;
    expect([watcherKarma.total, Object.keys(watcherKarma.today)]).toEqual([0, ["MESSAGE", "POST"]]);
    expectError(await get(await signUp(), world), 404, "POOL_NOT_FOUND");
    expectError(await get(new Client(), world), 401, "UNAUTHORIZED");
  });
});

describe("กระดานอันดับ", () => {
  const get = (client, world) => client.get(`/api/pools/${world.id}/leaderboard`);

  it("เฉพาะพี่ · 0 แต้มก็ติด · เสมอได้อันดับเดียวกัน · ไม่มีอวตาร/อีเมล", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    await give(world, a, 5);
    await give(world, b, 5);
    await give(world, junior, 99);
    const res = await get(a, world);
    const body = leaderboardResponseSchema.parse(res.body);
    expect(body.top.map((r) => [r.rank, r.score])).toEqual([[1, 5], [1, 5], [3, 0]]);
    expect(body.me).toEqual({ rank: 1, score: 5 });
    const text = JSON.stringify(res.body);
    for (const secret of [a.member.avatarName, "example.com", "avatar", "$2"]) expect(text).not.toContain(secret);
  });

  it("แสดง 10 แถว แต่อันดับของฉันบอกแม้อยู่ต่ำกว่า", async () => {
    const world = await makeWorld({ seniors: 11, juniors: 0 });
    for (const [i, senior] of world.seniors.entries()) await give(world, senior, 100 - i);
    const body = (await get(world.admin, world)).body; // ผู้ดูแล 0 แต้ม
    expect(body.top).toHaveLength(10);
    expect(body.me).toEqual({ rank: 12, score: 0 });
  });

  it("น้อง: 403 ก่อนเฉลย 200 หลัง · ผู้ชมได้ me=null", async () => {
    const world = await makeWorld();
    const [junior] = world.juniors;
    expectError(await get(junior, world), 403, "LEADERBOARD_HIDDEN");
    expect((await get(await observer(world), world)).body.me).toBeNull();
    await sql("UPDATE pools SET start_at = ?, end_at = ? WHERE id = ?", [new Date(Date.now() - 7200_000), new Date(Date.now() - 3600_000), world.id]);
    expect((await get(junior, world)).body.me).toBeNull();
  });
});

describe("คำใบ้", () => {
  const put = (client, pairingId, level, body) => client.put(`/api/pairings/${pairingId}/hints/${level}`, { body });
  const get = async (client, world) => hintsResponseSchema.parse((await client.get(`/api/pools/${world.id}/hints`)).body);

  it("เฉพาะพี่ของคู่เขียนได้ · ระดับ/ข้อความผิด · เฉลยหรือคู่จบแล้วเขียนไม่ได้", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [senior, other] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    const first = await put(senior, pairing.id, 1, " ชอบแมว ");
    expect(putHintResponseSchema.parse(first.body).hint.body).toBe("ชอบแมว");
    expect((await put(senior, pairing.id, 1, "ชอบหมา")).body.hint.body).toBe("ชอบหมา");
    for (const client of [other, junior, world.admin, await signUp()]) {
      expectError(await put(client, pairing.id, 1, "x"), 404, "PAIRING_NOT_FOUND");
    }
    expectError(await put(senior, 999999, 1, "x"), 404, "PAIRING_NOT_FOUND");
    expectError(await put(senior, pairing.id, 3, "x"), 404, "HINT_LEVEL_NOT_FOUND");
    expectError(await put(senior, pairing.id, 2, "  "), 400, "VALIDATION_ERROR");
    expectError(await put(senior, pairing.id, 2, "x".repeat(501)), 400, "VALIDATION_ERROR");

    await startPool(world.id);
    await pair(world, other, junior);
    expectError(await put(senior, pairing.id, 1, "x"), 409, "PAIRING_ENDED");
    await reveal(world);
    expectError(await put(senior, pairing.id, 1, "x"), 409, "POOL_REVEALED");
  });

  it("ผู้ชมไม่มีคำใบ้", async () => {
    const world = await makeWorld();
    const watcher = await observer(world);
    expectError(await watcher.get(`/api/pools/${world.id}/hints`), 403, "NO_HINTS_FOR_OBSERVER");
  });

  it("น้อง: ยังล็อก = ไม่มีข้อความในคำตอบ · ปลดที่ 50 / 100 ด้วยคะแนนตัวเอง · ไม่มีอะไรบอกตัวพี่", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    expect(await get(junior, world)).toEqual({ role: "JUNIOR", score: 0, hints: [] });
    const pairing = await pair(world, senior, junior);
    await put(senior, pairing.id, 1, "คำใบ้ลับหนึ่ง");

    let res = await junior.get(`/api/pools/${world.id}/hints`);
    expect(JSON.stringify(res.body)).not.toContain("คำใบ้ลับ");
    for (const secret of ["pairingId", "senior", senior.user.realName]) expect(JSON.stringify(res.body)).not.toContain(secret);
    expect(res.body.hints.map((h) => [h.written, h.unlocked])).toEqual([[true, false], [false, false]]);

    await give(world, junior, 50);
    res = await get(junior, world);
    expect(res.hints[0]).toMatchObject({ unlocked: true, body: "คำใบ้ลับหนึ่ง" });
    expect(res.hints[1].unlocked).toBe(false);

    const asSenior = await get(senior, world);
    expect(asSenior.juniors).toHaveLength(1);
    expect(asSenior.juniors[0]).toMatchObject({ pairingId: pairing.id, score: 50 });
    expect(asSenior.juniors[0].hints[0]).toMatchObject({ body: "คำใบ้ลับหนึ่ง", unlocked: true });
    expect(asSenior.juniors[0].hints[1].body).toBeNull();
    await reveal(world);
    expect((await get(junior, world)).hints.map((h) => h.unlocked)).toEqual([true, true]);
  });
});

describe("ทายพี่เทค", () => {
  const url = (world) => `/api/pools/${world.id}/guess`;

  it("น้องทาย/เปลี่ยนได้จนเฉลย · ก่อนเฉลยไม่มี correct · หลังเฉลยบอกถูกผิด", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [senior, other] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    expect((await junior.get(url(world))).body).toEqual({ guess: null });

    const put = (seniorId) => junior.put(url(world), { seniorId });
    expect(putGuessResponseSchema.parse((await put(other.member.id)).body).guess.seniorId).toBe(other.member.id);
    await put(senior.member.id);
    const before = getGuessResponseSchema.parse((await junior.get(url(world))).body);
    expect(before.guess.seniorId).toBe(senior.member.id);
    expect(before).not.toHaveProperty("correct");
    expect(before.guess.senior).not.toHaveProperty("avatarName");

    expectError(await put(junior.member.id), 400, "NOT_A_SENIOR");
    expectError(await put(999999), 404, "MEMBER_NOT_FOUND");
    expectError(await put("x"), 400, "VALIDATION_ERROR");
    expectError(await senior.get(url(world)), 403, "JUNIOR_ONLY");
    expectError(await senior.put(url(world), { seniorId: other.member.id }), 403, "JUNIOR_ONLY");

    await reveal(world);
    expectError(await put(other.member.id), 409, "POOL_REVEALED");
    expect((await junior.get(url(world))).body.correct).toBe(true);
  });
});
