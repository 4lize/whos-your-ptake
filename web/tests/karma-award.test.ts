import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { award, getScore } from "@/lib/services/karma";
import { resetDb } from "./helpers/db";
import { makeWorld, startPool } from "./helpers/world";

const NOW = () => new Date();

describe("karma.award", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  async function running() {
    const w = await makeWorld();
    await startPool(w.poolId);
    return w;
  }

  it("records an event with points + Thai dayKey; the score is the sum", async () => {
    const w = await running();
    const now = new Date("2026-12-04T20:00:00.000Z"); // 03:00 on the 5th in Thailand
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date("2026-12-01T00:00:00Z"), endAt: new Date("2026-12-30T00:00:00Z") } });
    const r = await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "POST", sourceId: 1, now });
    expect(r).toEqual({ awarded: true, points: 2 });
    const ev = await db.karmaEvent.findFirstOrThrow({ where: { memberId: w.j1.memberId } });
    expect(ev).toMatchObject({ type: "POST", points: 2, sourceId: 1, dayKey: "2026-12-05" });
    await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 7, now });
    expect(await getScore(db, w.j1.memberId)).toBe(3);
  });

  it("the same source twice gives points once, and does NOT poison the surrounding transaction", async () => {
    const w = await running();
    await db.$transaction(async (tx) => {
      const a = await award(tx, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 5, now: NOW() });
      const b = await award(tx, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 5, now: NOW() });
      expect(a.awarded).toBe(true);
      expect(b).toEqual({ awarded: false, points: 0, reason: "DUPLICATE" });
      // the transaction must still work after the duplicate
      expect(await tx.karmaEvent.count()).toBe(1);
    });
    expect(await getScore(db, w.j1.memberId)).toBe(1);
  });

  it("whispers earn nothing and write nothing", async () => {
    const w = await running();
    const r = await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 1, now: NOW(), isWhisper: true });
    expect(r).toEqual({ awarded: false, points: 0, reason: "WHISPER" });
    expect(await db.karmaEvent.count()).toBe(0);
  });

  it("daily cap: 10 messages count, the 11th does not; next Thai day starts fresh", async () => {
    const w = await running();
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date("2026-12-01T00:00:00Z"), endAt: new Date("2026-12-30T00:00:00Z") } });
    const day1 = new Date("2026-12-04T10:00:00.000Z");
    for (let i = 1; i <= 10; i++) {
      expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: i, now: day1 })).awarded).toBe(true);
    }
    expect(await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 11, now: day1 })).toEqual({ awarded: false, points: 0, reason: "CAP" });
    expect(await getScore(db, w.j1.memberId)).toBe(10);
    // 16:59 UTC is still the 4th in Thailand, 17:00 UTC is the 5th
    const stillDay1 = new Date("2026-12-04T16:59:59.999Z");
    expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 12, now: stillDay1 })).reason).toBe("CAP");
    const day2 = new Date("2026-12-04T17:00:00.000Z");
    expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MESSAGE", sourceId: 13, now: day2 })).awarded).toBe(true);
  });

  it("only while the pool is RUNNING", async () => {
    const w = await makeWorld(); // UPCOMING
    expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "POST", sourceId: 1, now: NOW() })).reason).toBe("PHASE");
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date(Date.now() - 86400_000), revealedAt: new Date() } });
    expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "POST", sourceId: 2, now: NOW() })).reason).toBe("PHASE");
  });

  it("observers earn nothing; juniors can't earn mission/impersonation points; seniors can", async () => {
    const w = await running();
    expect((await award(db, { poolId: w.poolId, memberId: w.obs.memberId, type: "POST", sourceId: 1, now: NOW() })).reason).toBe("ROLE");
    expect((await award(db, { poolId: w.poolId, memberId: w.j1.memberId, type: "MISSION_DOER", sourceId: 1, now: NOW() })).reason).toBe("ROLE");
    expect(await award(db, { poolId: w.poolId, memberId: w.bee.memberId, type: "MISSION_DOER", sourceId: 1, now: NOW() })).toEqual({ awarded: true, points: 25 });
  });

  it("a member from another pool or a missing member gets NOT_MEMBER", async () => {
    const w = await running();
    expect((await award(db, { poolId: w.poolId + 999, memberId: w.j1.memberId, type: "POST", sourceId: 1, now: NOW() })).reason).toBe("NOT_MEMBER");
    expect((await award(db, { poolId: w.poolId, memberId: 987654, type: "POST", sourceId: 1, now: NOW() })).reason).toBe("NOT_MEMBER");
  });
});
