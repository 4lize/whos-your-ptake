import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as karmaMe } from "@/app/api/pools/[poolId]/karma/me/route";
import { GET as listHints } from "@/app/api/pools/[poolId]/hints/route";
import { PUT as putHint } from "@/app/api/pairings/[pairingId]/hints/[level]/route";
import { GET as getGuess, PUT as putGuess } from "@/app/api/pools/[poolId]/guess/route";
import { POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { GET as listRooms } from "@/app/api/pools/[poolId]/rooms/route";
import { POST as sendMessage } from "@/app/api/rooms/[roomId]/messages/route";
import { getMemberScore } from "@/lib/services/karma";
import { bangkokDayKey } from "@/lib/rules/time";
import type { KarmaType } from "@/lib/generated/prisma/client";
import { TestClient, resetDb } from "./helpers/db";
import { makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });

async function pair(w: World, seniorId: number, juniorId: number) {
  const r = await w.admin.client.call(pairRoute, { method: "POST", body: { seniorId, juniorId }, ...P(w.poolId) });
  expect(r.status).toBe(201);
  return r.body.pairing.id as number;
}

/** ใส่แต้มตรงๆ ในฐานข้อมูล (จำลองว่าเล่นมาแล้ว) */
let sourceSeq = 10_000;
async function give(
  poolId: number,
  memberId: number,
  points: number,
  over: { type?: KarmaType; dayKey?: string } = {},
) {
  await db.karmaEvent.create({
    data: {
      poolId,
      memberId,
      points,
      type: over.type ?? "MESSAGE",
      sourceId: sourceSeq++,
      dayKey: over.dayKey ?? bangkokDayKey(new Date()),
    },
  });
}

const hintOf = (c: TestClient, pairingId: number, level: number | string, body: unknown) =>
  c.call(putHint, { method: "PUT", body, params: { pairingId: String(pairingId), level: String(level) } });
const hints = (c: TestClient, w: World) => c.call(listHints, P(w.poolId));
const guess = (c: TestClient, w: World, seniorId: unknown) =>
  c.call(putGuess, { method: "PUT", body: { seniorId }, ...P(w.poolId) });
const myGuess = (c: TestClient, w: World) => c.call(getGuess, P(w.poolId));

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("GET /karma/me", () => {
  it("shows total, today's usage per type with caps, and recent events (newest first)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await give(w.poolId, w.j1.memberId, 7, { dayKey: "2000-01-01" }); // วันก่อน: นับใน total ไม่นับวันนี้
    await give(w.poolId, w.j1.memberId, 1);
    await give(w.poolId, w.j1.memberId, 2, { type: "POST" });
    await give(w.poolId, w.j2.memberId, 99); // ของคนอื่น ต้องไม่ปน

    const r = await w.j1.client.call(karmaMe, P(w.poolId));
    expect(r.status).toBe(200);
    expect(r.body.total).toBe(10);
    expect(r.body.today).toEqual({
      MESSAGE: { used: 1, cap: 10, points: 1 },
      POST: { used: 1, cap: 3, points: 2 },
    });
    expect(r.body.recent.map((e: { points: number }) => e.points)).toEqual([2, 1, 7]);
    expect(r.body.recent[0]).toMatchObject({ type: "POST", points: 2 });
    expect(Object.keys(r.body.recent[0]).sort()).toEqual(["createdAt", "id", "points", "type"]);
  });

  it("recent is ordered by when it happened, not by insert order (back-dated rows, e.g. the demo seed)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const at = async (points: number, createdAt: string) => {
      await give(w.poolId, w.j1.memberId, points);
      await db.karmaEvent.updateMany({ where: { memberId: w.j1.memberId, points }, data: { createdAt: new Date(createdAt) } });
    };
    await at(3, "2026-01-03T00:00:00Z");
    await at(1, "2026-01-01T00:00:00Z"); // เก่าสุดแต่บันทึกทีหลัง
    await at(4, "2026-01-04T00:00:00Z");
    await at(5, "2026-01-04T00:00:00Z"); // เวลาเท่ากัน → id ใหม่กว่าก่อน

    const r = await w.j1.client.call(karmaMe, P(w.poolId));
    expect(r.body.recent.map((e: { points: number }) => e.points)).toEqual([5, 4, 3, 1]);
  });

  it("a senior sees all six types · recent is limited to 20 · observer 403 · outsider 404 · anonymous 401", async () => {
    const w = await makeWorld();
    for (let i = 0; i < 22; i++) await give(w.poolId, w.bee.memberId, 1);
    const r = await w.bee.client.call(karmaMe, P(w.poolId));
    expect(Object.keys(r.body.today).sort()).toEqual(
      ["GRANTER", "IMPERSONATOR", "MESSAGE", "MISSION_DOER", "MISSION_GIVER", "POST"].sort(),
    );
    expect(r.body.total).toBe(22);
    expect(r.body.recent).toHaveLength(20);

    expect((await w.obs.client.call(karmaMe, P(w.poolId))).status).toBe(403);
    const outsider = await signUp("Out");
    expect((await outsider.client.call(karmaMe, P(w.poolId))).status).toBe(404);
    expect((await new TestClient().call(karmaMe, P(w.poolId))).status).toBe(401);
  });

  it("getMemberScore: a junior can't see a senior's score before reveal (null + hidden), can after; others can", async () => {
    const w = await makeWorld();
    await give(w.poolId, w.bee.memberId, 25);
    await give(w.poolId, w.j2.memberId, 4);
    const senior = { id: w.bee.memberId, role: "SENIOR" };
    const junior = { id: w.j1.memberId, role: "JUNIOR" };

    expect(await getMemberScore(db, junior, senior, false)).toEqual({ score: null, hidden: true });
    expect(await getMemberScore(db, junior, senior, true)).toEqual({ score: 25, hidden: false });
    expect(await getMemberScore(db, junior, { id: w.j2.memberId, role: "JUNIOR" }, false)).toEqual({
      score: 4,
      hidden: false,
    });
    expect(await getMemberScore(db, { id: w.admin.memberId, role: "SENIOR" }, senior, false)).toEqual({
      score: 25,
      hidden: false,
    });
    expect(await getMemberScore(db, senior, senior, false)).toEqual({ score: 25, hidden: false });
  });
});

describe("karma from real chat messages (spec step 9 check)", () => {
  it("the 11th message of the day earns nothing and a whisper earns 0", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    const roomId = (await w.j1.client.call(listRooms, P(w.poolId))).body.rooms[0].id as number;
    const send = async (body: string, isWhisper = false) => {
      const r = await w.j1.client.call(sendMessage, {
        method: "POST",
        body: { body, isWhisper },
        params: { roomId: String(roomId) },
      });
      expect(r.status).toBe(201);
    };
    const total = async () => (await w.j1.client.call(karmaMe, P(w.poolId))).body;

    await send("กระซิบ", true);
    expect((await total()).total).toBe(0);
    for (let i = 1; i <= 11; i++) await send(`ข้อความที่ ${i}`);
    const after = await total();
    expect(after.total).toBe(10);
    expect(after.today.MESSAGE).toEqual({ used: 10, cap: 10, points: 1 });
  });
});

describe("hints", () => {
  it("the senior of the pairing writes and edits a hint (also before the pool starts)", async () => {
    const w = await makeWorld();
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    const r = await hintOf(w.bee.client, pairingId, 1, { body: "  ชอบกินหมูกระทะ  " });
    expect(r.status).toBe(200);
    expect(r.body.hint).toMatchObject({ pairingId, level: 1, body: "ชอบกินหมูกระทะ" });
    const again = await hintOf(w.bee.client, pairingId, 1, { body: "แก้แล้ว" });
    expect(again.body.hint.body).toBe("แก้แล้ว");
    expect(await db.hint.count()).toBe(1);
  });

  it("only the pairing's own senior may write: others (even the junior, the admin, an outsider) get 404", async () => {
    const w = await makeWorld();
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    const outsider = await signUp("Out");
    const otherPool = await makePool(outsider.client);
    expect(otherPool.poolId).not.toBe(w.poolId);
    for (const c of [w.admin.client, w.j1.client, w.obs.client, outsider.client]) {
      expect((await hintOf(c, pairingId, 1, { body: "แอบเขียน" })).status).toBe(404);
    }
    expect((await hintOf(new TestClient(), pairingId, 1, { body: "x" })).status).toBe(401);
    expect(await db.hint.count()).toBe(0);
  });

  it("rejects a bad level (404), an empty or too long body (400)", async () => {
    const w = await makeWorld();
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    for (const level of [0, 3, "abc"]) {
      expect((await hintOf(w.bee.client, pairingId, level, { body: "x" })).status).toBe(404);
    }
    for (const body of ["", "   ", "ก".repeat(501)]) {
      expect((await hintOf(w.bee.client, pairingId, 1, { body })).status).toBe(400);
    }
    expect((await hintOf(w.bee.client, pairingId, 2, { body: "ก".repeat(500) })).status).toBe(200);
  });

  it("no writing after reveal (409) or on an ended pairing (409)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const oldPairing = await pair(w, w.bee.memberId, w.j1.memberId);
    await pair(w, w.admin.memberId, w.j1.memberId); // ย้ายคู่หลังเริ่ม → คู่เก่าจบ
    const ended = await hintOf(w.bee.client, oldPairing, 1, { body: "x" });
    expect(ended.status).toBe(409);
    expect(ended.body.error.code).toBe("PAIRING_ENDED");

    const pairingId = await pair(w, w.bee.memberId, w.j2.memberId);
    await revealPool(w.poolId);
    const late = await hintOf(w.bee.client, pairingId, 1, { body: "x" });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("POOL_REVEALED");
  });

  it("a junior gets locked hints WITHOUT the body until their own score reaches 50 / 100", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    await hintOf(w.bee.client, pairingId, 1, { body: "ลับระดับหนึ่ง" });
    await hintOf(w.bee.client, pairingId, 2, { body: "ลับระดับสอง" });
    await give(w.poolId, w.j1.memberId, 49);
    await give(w.poolId, w.bee.memberId, 500); // แต้มของพี่ไม่เกี่ยว

    const locked = await hints(w.j1.client, w);
    expect(locked.status).toBe(200);
    expect(locked.body).toEqual({
      role: "JUNIOR",
      score: 49,
      hints: [
        { level: 1, threshold: 50, written: true, unlocked: false },
        { level: 2, threshold: 100, written: true, unlocked: false },
      ],
    });
    expect(JSON.stringify(locked.body)).not.toContain("ลับระดับ");

    await give(w.poolId, w.j1.memberId, 1);
    const one = await hints(w.j1.client, w);
    expect(one.body.hints[0]).toEqual({ level: 1, threshold: 50, written: true, unlocked: true, body: "ลับระดับหนึ่ง" });
    expect(one.body.hints[1]).not.toHaveProperty("body");

    await give(w.poolId, w.j1.memberId, 50);
    const two = await hints(w.j1.client, w);
    expect(two.body.hints[1]).toMatchObject({ unlocked: true, body: "ลับระดับสอง" });
  });

  it("the junior response never carries the senior's identity or the pairing id", async () => {
    const w = await makeWorld();
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    await hintOf(w.bee.client, pairingId, 1, { body: "คำใบ้" });
    await give(w.poolId, w.j1.memberId, 200);
    const r = await hints(w.j1.client, w);
    const text = JSON.stringify(r.body);
    expect(text).not.toContain("Bee");
    expect(text).not.toContain("memberId");
    expect(text).not.toContain("pairingId");
    expect(text).not.toContain("seniorId");
  });

  it("not written yet → written:false, no body · reveal unlocks everything · unpaired junior → empty list", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const pairingId = await pair(w, w.bee.memberId, w.j1.memberId);
    await hintOf(w.bee.client, pairingId, 2, { body: "เฉลยแล้วเห็น" });
    expect((await hints(w.j2.client, w)).body).toEqual({ role: "JUNIOR", score: 0, hints: [] });

    await revealPool(w.poolId);
    const r = await hints(w.j1.client, w);
    expect(r.body.hints).toEqual([
      { level: 1, threshold: 50, written: false, unlocked: true },
      { level: 2, threshold: 100, written: true, unlocked: true, body: "เฉลยแล้วเห็น" },
    ]);
  });

  it("after a pair change the junior reads the NEW senior's hints", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const oldPairing = await pair(w, w.bee.memberId, w.j1.memberId);
    await hintOf(w.bee.client, oldPairing, 1, { body: "ของคู่เก่า" });
    const newPairing = await pair(w, w.admin.memberId, w.j1.memberId);
    await hintOf(w.admin.client, newPairing, 1, { body: "ของคู่ใหม่" });
    await give(w.poolId, w.j1.memberId, 60);
    const r = await hints(w.j1.client, w);
    expect(r.body.hints[0].body).toBe("ของคู่ใหม่");
    expect(JSON.stringify(r.body)).not.toContain("ของคู่เก่า");
  });

  it("a senior sees only the hints they wrote, per junior with that junior's score · observer 403", async () => {
    const w = await makeWorld();
    const mine = await pair(w, w.bee.memberId, w.j1.memberId);
    const theirs = await pair(w, w.admin.memberId, w.j2.memberId);
    await hintOf(w.bee.client, mine, 1, { body: "ของฉัน" });
    await hintOf(w.admin.client, theirs, 1, { body: "ของคนอื่น" });
    await give(w.poolId, w.j1.memberId, 55);

    const r = await hints(w.bee.client, w);
    expect(r.status).toBe(200);
    expect(r.body.role).toBe("SENIOR");
    expect(r.body.juniors).toHaveLength(1);
    expect(r.body.juniors[0]).toMatchObject({
      pairingId: mine,
      score: 55,
      junior: { memberId: w.j1.memberId, nickname: "Jun1" },
    });
    expect(r.body.juniors[0].hints).toEqual([
      { level: 1, threshold: 50, written: true, unlocked: true, body: "ของฉัน" },
      { level: 2, threshold: 100, written: false, unlocked: false, body: null },
    ]);
    expect(JSON.stringify(r.body)).not.toContain("ของคนอื่น");

    expect((await hints(w.obs.client, w)).status).toBe(403);
  });
});

describe("guess", () => {
  it("a junior guesses and may change the answer until reveal; `correct` is absent before reveal", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    expect((await myGuess(w.j1.client, w)).body).toEqual({ guess: null });

    const first = await guess(w.j1.client, w, w.admin.memberId);
    expect(first.status).toBe(200);
    expect(first.body.guess.seniorId).toBe(w.admin.memberId);
    expect(first.body).not.toHaveProperty("correct");

    await guess(w.j1.client, w, w.bee.memberId);
    expect(await db.guess.count()).toBe(1);
    const r = await myGuess(w.j1.client, w);
    expect(r.body.guess).toMatchObject({
      seniorId: w.bee.memberId,
      senior: { memberId: w.bee.memberId, realName: "Real Bee" },
    });
    expect(r.body).not.toHaveProperty("correct");
    expect(JSON.stringify(r.body)).not.toContain("avatar");
    expect(JSON.stringify(r.body)).not.toContain("@example.com");
  });

  it("after reveal: no more changes (409) and `correct` is true / false / null", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    await pair(w, w.bee.memberId, w.j2.memberId);
    await guess(w.j1.client, w, w.bee.memberId);
    await guess(w.j2.client, w, w.admin.memberId);
    await revealPool(w.poolId);

    const late = await guess(w.j1.client, w, w.admin.memberId);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe("POOL_REVEALED");
    expect((await myGuess(w.j1.client, w)).body.correct).toBe(true);
    expect((await myGuess(w.j2.client, w)).body.correct).toBe(false);

    await db.pairing.updateMany({ where: { juniorId: w.j2.memberId }, data: { activeJuniorId: null, endedAt: new Date() } });
    expect((await myGuess(w.j2.client, w)).body.correct).toBe(null);
  });

  it("only juniors guess, and only a senior of this pool is a valid target", async () => {
    const w = await makeWorld();
    for (const who of [w.admin, w.bee, w.obs]) {
      expect((await guess(who.client, w, w.bee.memberId)).status).toBe(403);
      expect((await myGuess(who.client, w)).status).toBe(403);
    }
    const outsider = await signUp("Out");
    const other = await makePool(outsider.client);
    expect((await guess(w.j1.client, w, other.memberId)).status).toBe(404); // พี่ของบ้านอื่น
    const notSenior = await guess(w.j1.client, w, w.j2.memberId);
    expect(notSenior.status).toBe(400);
    expect(notSenior.body.error.code).toBe("NOT_A_SENIOR");
    expect((await guess(w.j1.client, w, "abc")).status).toBe(400);
    expect((await guess(outsider.client, w, w.bee.memberId)).status).toBe(404);
    expect(await db.guess.count()).toBe(0);
  });
});
