import { describe, expect, it } from "vitest";
import {
  addHours,
  bangkokDayKey,
  bangkokDayRange,
  isRevealed,
  poolPhase,
  revealTime,
  type PoolTimes,
} from "@/lib/rules/time";

const start = new Date("2026-12-04T01:00:00.000Z");
const end = new Date("2026-12-10T01:00:00.000Z");
const pool = (revealedAt: Date | null = null): PoolTimes => ({ startAt: start, endAt: end, revealedAt });

describe("revealTime / isRevealed", () => {
  it("revealTime = revealedAt ?? endAt", () => {
    expect(revealTime(pool())).toEqual(end);
    const early = new Date("2026-12-06T00:00:00.000Z");
    expect(revealTime(pool(early))).toEqual(early);
  });

  it("is not revealed 1 ms before endAt, revealed exactly at endAt", () => {
    expect(isRevealed(pool(), new Date(end.getTime() - 1))).toBe(false);
    expect(isRevealed(pool(), end)).toBe(true);
    expect(isRevealed(pool(), new Date(end.getTime() + 1))).toBe(true);
  });

  it("a manual reveal counts immediately, even long before endAt", () => {
    const now = new Date("2026-12-05T00:00:00.000Z");
    expect(isRevealed(pool(now), now)).toBe(true);
    expect(isRevealed(pool(now), new Date("2026-12-04T05:00:00.000Z"))).toBe(true);
  });
});

describe("poolPhase", () => {
  it("UPCOMING before startAt, RUNNING exactly at startAt", () => {
    expect(poolPhase(pool(), new Date(start.getTime() - 1))).toBe("UPCOMING");
    expect(poolPhase(pool(), start)).toBe("RUNNING");
  });
  it("RUNNING until endAt, REVEALED at endAt", () => {
    expect(poolPhase(pool(), new Date(end.getTime() - 1))).toBe("RUNNING");
    expect(poolPhase(pool(), end)).toBe("REVEALED");
  });
  it("a manual reveal wins even before the start time", () => {
    const early = new Date("2026-12-03T00:00:00.000Z");
    expect(poolPhase(pool(early), early)).toBe("REVEALED");
  });
});

describe("bangkokDayKey", () => {
  it("rolls over at Thai midnight (17:00:00.000Z)", () => {
    expect(bangkokDayKey(new Date("2026-12-04T16:59:59.999Z"))).toBe("2026-12-04");
    expect(bangkokDayKey(new Date("2026-12-04T17:00:00.000Z"))).toBe("2026-12-05");
  });
  it("crosses the year boundary", () => {
    expect(bangkokDayKey(new Date("2026-12-31T16:59:59.999Z"))).toBe("2026-12-31");
    expect(bangkokDayKey(new Date("2026-12-31T17:00:00.000Z"))).toBe("2027-01-01");
  });
  it("handles a leap day", () => {
    expect(bangkokDayKey(new Date("2028-02-28T17:00:00.000Z"))).toBe("2028-02-29");
    expect(bangkokDayKey(new Date("2028-02-29T17:00:00.000Z"))).toBe("2028-03-01");
  });
  it("throws on an invalid date", () => {
    expect(() => bangkokDayKey(new Date("nope"))).toThrow();
  });
});

describe("addHours", () => {
  it("adds without mutating", () => {
    const d = new Date("2026-12-04T00:00:00.000Z");
    expect(addHours(d, 24).toISOString()).toBe("2026-12-05T00:00:00.000Z");
    expect(d.toISOString()).toBe("2026-12-04T00:00:00.000Z");
  });
});

describe("bangkokDayRange", () => {
  it("covers exactly one Thai day [00:00, next 00:00)", () => {
    const r = bangkokDayRange(new Date("2026-12-04T20:00:00.000Z")); // 03:00 on the 5th in Thailand
    expect(r.start.toISOString()).toBe("2026-12-04T17:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-05T17:00:00.000Z");
    expect(bangkokDayKey(r.start)).toBe("2026-12-05");
    expect(bangkokDayKey(new Date(r.end.getTime() - 1))).toBe("2026-12-05");
  });
});
