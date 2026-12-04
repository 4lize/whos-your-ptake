import { describe, expect, it } from "vitest";
import {
  HINT_THRESHOLDS,
  KARMA_RULES,
  KARMA_TYPES,
  canEarn,
  hintUnlocked,
  maxPerDay,
  missionPairAlreadyCounted,
  rankByScore,
} from "@/lib/rules/karma";
import { KarmaType } from "@/lib/generated/prisma/enums";

const base = { countedToday: 0, phase: "RUNNING" as const, role: "JUNIOR" as const };

describe("KARMA_RULES (draft table)", () => {
  it("covers exactly the Prisma KarmaType enum", () => {
    expect([...KARMA_TYPES].sort()).toEqual(Object.values(KarmaType).sort());
    expect(Object.keys(KARMA_RULES).sort()).toEqual(Object.values(KarmaType).sort());
  });
  it("draft values from spec section 7", () => {
    expect(KARMA_RULES.MESSAGE).toEqual({ points: 1, dailyCap: 10 });
    expect(KARMA_RULES.POST).toEqual({ points: 2, dailyCap: 3 });
    expect(KARMA_RULES.MISSION_GIVER).toEqual({ points: 25, dailyCap: 2 });
    expect(KARMA_RULES.MISSION_DOER).toEqual({ points: 25, dailyCap: 2 });
    expect(KARMA_RULES.IMPERSONATOR).toEqual({ points: 10, dailyCap: 1 });
    expect(KARMA_RULES.GRANTER).toEqual({ points: 10, dailyCap: 1 });
  });
  it("maxPerDay = points × cap", () => {
    expect(maxPerDay("MESSAGE")).toBe(10);
    expect(maxPerDay("POST")).toBe(6);
    expect(maxPerDay("MISSION_GIVER")).toBe(50);
  });
});

describe("canEarn", () => {
  it("the 10th message of the day counts, the 11th does not", () => {
    expect(canEarn({ ...base, type: "MESSAGE", countedToday: 9 })).toEqual({ ok: true, points: 1 });
    expect(canEarn({ ...base, type: "MESSAGE", countedToday: 10 })).toEqual({ ok: false, reason: "CAP" });
  });
  it("whispers never earn", () => {
    expect(canEarn({ ...base, type: "MESSAGE", isWhisper: true })).toEqual({ ok: false, reason: "WHISPER" });
  });
  it("only while RUNNING", () => {
    expect(canEarn({ ...base, type: "POST", phase: "UPCOMING" })).toEqual({ ok: false, reason: "PHASE" });
    expect(canEarn({ ...base, type: "POST", phase: "REVEALED" })).toEqual({ ok: false, reason: "PHASE" });
  });
  it("observers earn nothing", () => {
    expect(canEarn({ ...base, type: "POST", role: "OBSERVER" })).toEqual({ ok: false, reason: "ROLE" });
  });
  it("juniors can earn MESSAGE and POST only; seniors everything", () => {
    for (const t of ["MISSION_GIVER", "MISSION_DOER", "IMPERSONATOR", "GRANTER"] as const) {
      expect(canEarn({ ...base, type: t })).toEqual({ ok: false, reason: "ROLE" });
      expect(canEarn({ ...base, type: t, role: "SENIOR" })).toEqual({ ok: true, points: KARMA_RULES[t].points });
    }
    expect(canEarn({ ...base, type: "POST", role: "SENIOR" }).ok).toBe(true);
  });
  it("cap of 1 for impersonation types", () => {
    expect(canEarn({ ...base, role: "SENIOR", type: "IMPERSONATOR", countedToday: 1 })).toEqual({ ok: false, reason: "CAP" });
  });
});

describe("missionPairAlreadyCounted", () => {
  const today = [{ giverId: 1, doerId: 2 }];
  it("same pair counts once per day", () => {
    expect(missionPairAlreadyCounted(today, { giverId: 1, doerId: 2 })).toBe(true);
    expect(missionPairAlreadyCounted(today, { giverId: 2, doerId: 1 })).toBe(false);
    expect(missionPairAlreadyCounted(today, { giverId: 1, doerId: 3 })).toBe(false);
    expect(missionPairAlreadyCounted([], { giverId: 1, doerId: 2 })).toBe(false);
  });
});

describe("hintUnlocked", () => {
  it("thresholds 50 / 100", () => {
    expect(HINT_THRESHOLDS).toEqual({ 1: 50, 2: 100 });
    expect(hintUnlocked(1, 49, false)).toBe(false);
    expect(hintUnlocked(1, 50, false)).toBe(true);
    expect(hintUnlocked(2, 99, false)).toBe(false);
    expect(hintUnlocked(2, 100, false)).toBe(true);
    expect(hintUnlocked(2, 5000, false)).toBe(true);
  });
  it("after reveal everything is unlocked", () => {
    expect(hintUnlocked(1, 0, true)).toBe(true);
    expect(hintUnlocked(2, 0, true)).toBe(true);
  });
});

describe("rankByScore", () => {
  it("highest first, ties share a rank and the next rank skips, ties ordered by id", () => {
    const ranked = rankByScore([
      { id: 4, score: 0 },
      { id: 3, score: 10 },
      { id: 1, score: 30 },
      { id: 2, score: 10 },
    ]);
    expect(ranked.map((r) => [r.id, r.rank])).toEqual([[1, 1], [2, 2], [3, 2], [4, 4]]);
  });
  it("does not mutate the input; empty list stays empty", () => {
    const input = [{ id: 2, score: 1 }, { id: 1, score: 5 }];
    rankByScore(input);
    expect(input.map((r) => r.id)).toEqual([2, 1]);
    expect(rankByScore([])).toEqual([]);
  });
});
