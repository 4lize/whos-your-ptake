// เทสกฎทั้งหมดใน rules.js (ไม่ต้องมีฐานข้อมูล)
// ยกเคสมาจาก web/tests/rules/* ครบทุกข้อ เพื่อยืนยันว่ากฎไม่เปลี่ยนตอนย้าย
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, it, expect } from "vitest";

const require = createRequire(import.meta.url);
const rules = require("../rules.js");

// รายการค่า ENUM ในตาราง (ต้องตรงกับค่าที่กฎใช้)
const schema = readFileSync(new URL("../schema.sql", import.meta.url), "utf8");
const enumOf = (table, column) => {
  const body = schema.split(`CREATE TABLE IF NOT EXISTS ${table} (`)[1];
  const list = body.match(new RegExp(`^\\s*${column}\\s+ENUM\\(([^)]*)\\)`, "m"))[1];
  return list.split(",").map((v) => v.trim().replaceAll("'", ""));
};

// ---------- time ----------
describe("rules: time", () => {
const { addHours, bangkokDayKey, bangkokDayRange, isRevealed, poolPhase, revealTime } = rules;
const start = new Date("2026-12-04T01:00:00.000Z");
const end = new Date("2026-12-10T01:00:00.000Z");
const pool = (revealedAt = null) => ({ startAt: start, endAt: end, revealedAt });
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
});

// ---------- pool ----------
describe("rules: pool", () => {
const { checkPoolDates } = rules;
const at = (day) => new Date(Date.UTC(2026, 7, day));
const pool = { startAt: at(10), endAt: at(20), revealedAt: null };
const before = at(5);
const during = at(15);
const after = at(25);
describe("checkPoolDates", () => {
    it("before start: both can move; only real changes are returned", () => {
        expect(checkPoolDates(pool, { startAt: at(11), endAt: at(21) }, before)).toEqual({
            ok: true,
            changes: { startAt: at(11), endAt: at(21) },
        });
        expect(checkPoolDates(pool, { startAt: at(1) }, before)).toEqual({ ok: true, changes: { startAt: at(1) } }); // เริ่มเลยก็ได้
        expect(checkPoolDates(pool, {}, before)).toEqual({ ok: true, changes: {} });
    });
    it("once started, startAt is locked (the instant it starts counts) but endAt can still move", () => {
        expect(checkPoolDates(pool, { startAt: at(16) }, during)).toEqual({ ok: false, reason: "STARTED" });
        expect(checkPoolDates(pool, { startAt: at(11) }, at(10))).toEqual({ ok: false, reason: "STARTED" });
        expect(checkPoolDates(pool, { endAt: at(30) }, during)).toEqual({ ok: true, changes: { endAt: at(30) } });
    });
    it("sending back the same value is not a change, even after start or reveal", () => {
        const same = { startAt: at(10), endAt: at(20) };
        expect(checkPoolDates(pool, same, during)).toEqual({ ok: true, changes: {} });
        expect(checkPoolDates(pool, same, after)).toEqual({ ok: true, changes: {} });
    });
    it("after reveal (button or end time) neither date can change", () => {
        const pressed = { ...pool, revealedAt: at(7) };
        expect(checkPoolDates(pressed, { endAt: at(30) }, before)).toEqual({ ok: false, reason: "REVEALED" });
        expect(checkPoolDates(pressed, { startAt: at(12) }, before)).toEqual({ ok: false, reason: "REVEALED" });
        expect(checkPoolDates(pool, { endAt: at(30) }, after)).toEqual({ ok: false, reason: "REVEALED" });
        expect(checkPoolDates(pool, { endAt: at(30) }, at(20))).toEqual({ ok: false, reason: "REVEALED" });
    });
    it("new endAt must be in the future", () => {
        expect(checkPoolDates(pool, { endAt: at(14) }, during)).toEqual({ ok: false, reason: "END_IN_PAST" });
        expect(checkPoolDates(pool, { endAt: at(15) }, during)).toEqual({ ok: false, reason: "END_IN_PAST" });
    });
    it("the result must keep startAt < endAt", () => {
        expect(checkPoolDates(pool, { startAt: at(20) }, before)).toEqual({ ok: false, reason: "BAD_RANGE" });
        expect(checkPoolDates(pool, { endAt: at(9) }, before)).toEqual({ ok: false, reason: "BAD_RANGE" });
        expect(checkPoolDates(pool, { startAt: at(22), endAt: at(23) }, before).ok).toBe(true); // ย้ายทั้งช่วงพร้อมกัน
    });
});
});

// ---------- impersonation ----------
describe("rules: impersonation", () => {
const { GRANT_DURATION_MS, PENDING_TTL_MS, grantComputedStatus, grantExpiresAt, isGrantActive, isPendingExpired } = rules;
const accepted = new Date("2026-12-05T03:00:00.000Z");
const expires = new Date(accepted.getTime() + GRANT_DURATION_MS);
const pool = (over = {}) => ({
    startAt: new Date("2026-12-04T01:00:00.000Z"),
    endAt: new Date("2026-12-20T01:00:00.000Z"),
    revealedAt: null,
    ...over,
});
const active = { status: "ACTIVE", expiresAt: expires };
describe("constants", () => {
    it("24 h and 48 h", () => {
        expect(GRANT_DURATION_MS).toBe(24 * 3600 * 1000);
        expect(PENDING_TTL_MS).toBe(48 * 3600 * 1000);
    });
    it("grantExpiresAt = acceptedAt + 24 h", () => {
        expect(grantExpiresAt(accepted)).toEqual(expires);
    });
});
describe("isGrantActive", () => {
    it("active 1 ms before 24 h, inactive exactly at 24 h", () => {
        expect(isGrantActive(active, pool(), new Date(expires.getTime() - 1))).toBe(true);
        expect(isGrantActive(active, pool(), expires)).toBe(false);
    });
    it("is inactive when the pool ends (auto reveal) before 24 h", () => {
        const p = pool({ endAt: new Date(accepted.getTime() + 3600_000) });
        expect(isGrantActive(active, p, new Date(accepted.getTime() + 3599_999))).toBe(true);
        expect(isGrantActive(active, p, new Date(accepted.getTime() + 3600_000))).toBe(false);
    });
    it("is inactive after a manual reveal before 24 h", () => {
        const now = new Date(accepted.getTime() + 3600_000);
        expect(isGrantActive(active, pool({ revealedAt: now }), now)).toBe(false);
    });
    it("only ACTIVE grants count", () => {
        for (const status of ["PENDING", "DECLINED", "ENDED"]) {
            expect(isGrantActive({ status, expiresAt: expires }, pool(), accepted)).toBe(false);
        }
    });
    it("ACTIVE without expiresAt is never active", () => {
        expect(isGrantActive({ status: "ACTIVE", expiresAt: null }, pool(), accepted)).toBe(false);
    });
});
describe("isPendingExpired", () => {
    const requestedAt = new Date("2026-12-05T00:00:00.000Z");
    const g = { status: "PENDING", requestedAt };
    it("boundary at 48 h", () => {
        expect(isPendingExpired(g, new Date(requestedAt.getTime() + PENDING_TTL_MS - 1))).toBe(false);
        expect(isPendingExpired(g, new Date(requestedAt.getTime() + PENDING_TTL_MS))).toBe(true);
    });
    it("non-PENDING is never 'pending expired'", () => {
        const late = new Date(requestedAt.getTime() + PENDING_TTL_MS * 2);
        expect(isPendingExpired({ status: "ACTIVE", requestedAt }, late)).toBe(false);
    });
});
describe("grantComputedStatus", () => {
    const requestedAt = new Date("2026-12-05T00:00:00.000Z");
    const base = { requestedAt, expiresAt: expires };
    it("passes through stored states", () => {
        expect(grantComputedStatus({ ...base, status: "DECLINED" }, pool(), accepted)).toBe("DECLINED");
        expect(grantComputedStatus({ ...base, status: "ENDED" }, pool(), accepted)).toBe("ENDED");
    });
    it("PENDING → PENDING, then EXPIRED after 48 h", () => {
        const g = { ...base, status: "PENDING", expiresAt: null };
        expect(grantComputedStatus(g, pool(), requestedAt)).toBe("PENDING");
        expect(grantComputedStatus(g, pool(), new Date(requestedAt.getTime() + PENDING_TTL_MS))).toBe("EXPIRED");
    });
    it("ACTIVE → ACTIVE, EXPIRED after 24 h, ENDED_BY_REVEAL after reveal", () => {
        const g = { ...base, status: "ACTIVE" };
        expect(grantComputedStatus(g, pool(), accepted)).toBe("ACTIVE");
        expect(grantComputedStatus(g, pool(), expires)).toBe("EXPIRED");
        const early = new Date(accepted.getTime() + 1000);
        expect(grantComputedStatus(g, pool({ revealedAt: early }), early)).toBe("ENDED_BY_REVEAL");
    });
    it("reveal wins over timeout when both passed", () => {
        const g = { ...base, status: "ACTIVE" };
        const late = new Date(expires.getTime() + 1000);
        expect(grantComputedStatus(g, pool({ endAt: expires }), late)).toBe("ENDED_BY_REVEAL");
    });
});
});

// ---------- visibility ----------
describe("rules: visibility", () => {
const { canPost, canSeeMissions, canSeeScore, postKindFilter } = rules;
const m = (role, status = "ACTIVE") => ({ id: 1, role, status });
describe("canSeeMissions", () => {
    it("only active seniors", () => {
        expect(canSeeMissions(m("SENIOR"))).toBe(true);
        expect(canSeeMissions(m("JUNIOR"))).toBe(false);
        expect(canSeeMissions(m("OBSERVER"))).toBe(false);
        expect(canSeeMissions(m("SENIOR", "LEFT"))).toBe(false);
    });
});
describe("postKindFilter", () => {
    it("seniors see everything, everyone else NORMAL only", () => {
        expect(postKindFilter(m("SENIOR"))).toEqual({});
        expect(postKindFilter(m("JUNIOR"))).toEqual({ kind: "NORMAL" });
        expect(postKindFilter(m("OBSERVER"))).toEqual({ kind: "NORMAL" });
    });
});
describe("canPost", () => {
    it("seniors post both kinds, juniors normal only, observers normal only", () => {
        expect(canPost(m("SENIOR"), "NORMAL")).toBe(true);
        expect(canPost(m("SENIOR"), "MISSION")).toBe(true);
        expect(canPost(m("JUNIOR"), "NORMAL")).toBe(true);
        expect(canPost(m("JUNIOR"), "MISSION")).toBe(false);
        expect(canPost(m("OBSERVER"), "NORMAL")).toBe(true);
        expect(canPost(m("OBSERVER"), "MISSION")).toBe(false);
    });
});
describe("canSeeScore (spec section 7)", () => {
    const junior = { id: 1, role: "JUNIOR" };
    const senior = { id: 2, role: "SENIOR" };
    const otherJunior = { id: 3, role: "JUNIOR" };
    it("you always see yourself", () => {
        expect(canSeeScore(junior, junior, false)).toBe(true);
        expect(canSeeScore(senior, senior, false)).toBe(true);
    });
    it("a junior can't see a senior's score before reveal, can after", () => {
        expect(canSeeScore(junior, senior, false)).toBe(false);
        expect(canSeeScore(junior, senior, true)).toBe(true);
    });
    it("juniors see juniors; seniors and observers see everyone", () => {
        expect(canSeeScore(junior, otherJunior, false)).toBe(true);
        expect(canSeeScore(senior, junior, false)).toBe(true);
        expect(canSeeScore({ id: 9, role: "OBSERVER" }, senior, false)).toBe(true);
    });
});
});

// ---------- karma ----------
describe("rules: karma", () => {
const { HINT_THRESHOLDS, KARMA_RULES, KARMA_TYPES, canEarn, hintUnlocked, maxPerDay, missionPairAlreadyCounted, rankByScore } = rules;
const base = { countedToday: 0, phase: "RUNNING", role: "JUNIOR" };
describe("KARMA_RULES (draft table)", () => {
    it("covers exactly the ENUM ใน schema.sql", () => {
        expect([...KARMA_TYPES].sort()).toEqual(enumOf("karma_events", "type").sort());
        expect(Object.keys(KARMA_RULES).sort()).toEqual(enumOf("karma_events", "type").sort());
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
        expect(canEarn({ ...base, type: "MESSAGE", phase: "UPCOMING" })).toEqual({ ok: false, reason: "PHASE" });
        expect(canEarn({ ...base, type: "MESSAGE", phase: "REVEALED" })).toEqual({ ok: false, reason: "PHASE" });
    });
    it("observers earn from posts and messages only", () => {
        expect(canEarn({ ...base, type: "POST", role: "OBSERVER" })).toEqual({ ok: true, points: KARMA_RULES.POST.points });
        expect(canEarn({ ...base, type: "MISSION_DOER", role: "OBSERVER" })).toEqual({ ok: false, reason: "ROLE" });
    });
    it("juniors can earn MESSAGE and POST only; seniors everything", () => {
        for (const t of ["MISSION_GIVER", "MISSION_DOER", "IMPERSONATOR", "GRANTER"]) {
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
});

// ---------- mission ----------
describe("rules: mission", () => {
const { MISSION_COMMANDS, MISSION_STATUSES, canIssue, nextMissionStatus } = rules;
describe("mission state machine", () => {
    it("statuses match ENUM ใน schema.sql", () => {
        expect([...MISSION_STATUSES].sort()).toEqual(enumOf("missions", "status").sort());
    });
    // every (status, command) pair: the whole table, written out
    const table = {
        OPEN: { interest: "OPEN", accept: "ACCEPTED", cancel: "CANCELLED" },
        ACCEPTED: { submit: "SUBMITTED", cancel: "CANCELLED" },
        SUBMITTED: { confirm: "CONFIRMED", cancel: "CANCELLED" },
        CONFIRMED: {},
        CANCELLED: {},
    };
    for (const status of MISSION_STATUSES) {
        for (const command of MISSION_COMMANDS) {
            const expected = table[status][command] ?? null;
            it(`${status} + ${command} → ${expected ?? "not allowed"}`, () => {
                expect(nextMissionStatus(status, command)).toBe(expected);
            });
        }
    }
});
describe("who may issue each command", () => {
    it("owner: accept, confirm, cancel · never interest/submit", () => {
        expect(canIssue("accept", "OWNER")).toBe(true);
        expect(canIssue("confirm", "OWNER")).toBe(true);
        expect(canIssue("cancel", "OWNER")).toBe(true);
        expect(canIssue("interest", "OWNER")).toBe(false);
        expect(canIssue("submit", "OWNER")).toBe(false);
    });
    it("doer: submit, cancel only", () => {
        expect(canIssue("submit", "DOER")).toBe(true);
        expect(canIssue("cancel", "DOER")).toBe(true);
        for (const c of ["interest", "accept", "confirm"])
            expect(canIssue(c, "DOER")).toBe(false);
    });
    it("other senior: interest only", () => {
        expect(canIssue("interest", "OTHER")).toBe(true);
        for (const c of ["accept", "submit", "confirm", "cancel"])
            expect(canIssue(c, "OTHER")).toBe(false);
    });
});
});

// ---------- pairing ----------
describe("rules: pairing", () => {
const { randomPairing, shuffle } = rules;
const range = (n, from = 1) => Array.from({ length: n }, (_, i) => i + from);
// deterministic rng (mulberry32) shaped like crypto.randomInt(max)
function seeded(seed) {
    let a = seed >>> 0;
    return (max) => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
    };
}
function counts(pairs) {
    const m = new Map();
    for (const p of pairs)
        m.set(p.seniorId, (m.get(p.seniorId) ?? 0) + 1);
    return m;
}
describe("shuffle", () => {
    it("returns a permutation and does not mutate", () => {
        const input = range(20);
        const copy = [...input];
        const out = shuffle(input, seeded(1));
        expect(input).toEqual(copy);
        expect([...out].sort((a, b) => a - b)).toEqual(copy);
    });
    it("is reproducible with the same seed, differs across seeds", () => {
        expect(shuffle(range(20), seeded(7))).toEqual(shuffle(range(20), seeded(7)));
        expect(shuffle(range(20), seeded(7))).not.toEqual(shuffle(range(20), seeded(8)));
    });
});
describe("shuffle is a uniform Fisher–Yates (not Sattolo)", () => {
    it("asks the rng for a number in [0, i] — the first call gets max = length", () => {
        const maxes = [];
        shuffle(range(5), (max) => {
            maxes.push(max);
            return 0;
        });
        expect(maxes).toEqual([5, 4, 3, 2]);
    });
    it("can leave an element where it was (Sattolo never would)", () => {
        let someFixedPoint = false;
        for (let seed = 0; seed < 200 && !someFixedPoint; seed++) {
            const input = range(5);
            const out = shuffle(input, seeded(seed));
            someFixedPoint = out.some((v, i) => v === input[i]);
        }
        expect(someFixedPoint).toBe(true);
    });
});
describe("randomPairing", () => {
    it("property: every junior exactly once, counts differ by <= 1, ids valid", () => {
        for (let i = 0; i < 300; i++) {
            const rng = seeded(i);
            const s = 1 + rng(8);
            const j = rng(15);
            const seniors = range(s, 100);
            const juniors = range(j, 500);
            const { pairs, unpairedSeniors } = randomPairing(seniors, juniors, rng);
            expect(pairs).toHaveLength(j);
            expect(new Set(pairs.map((p) => p.juniorId))).toEqual(new Set(juniors));
            expect(pairs.every((p) => seniors.includes(p.seniorId))).toBe(true);
            const c = counts(pairs);
            const values = seniors.map((id) => c.get(id) ?? 0);
            expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(1);
            // unpairedSeniors = exactly the seniors with 0 pairs
            expect([...unpairedSeniors].sort()).toEqual(seniors.filter((id) => !c.has(id)).sort());
        }
    });
    it("more seniors than juniors → leftovers unpaired", () => {
        const { pairs, unpairedSeniors } = randomPairing(range(5, 1), range(2, 10), seeded(3));
        expect(pairs).toHaveLength(2);
        expect(unpairedSeniors).toHaveLength(3);
    });
    it("no juniors → no pairs, all seniors unpaired", () => {
        const { pairs, unpairedSeniors } = randomPairing([1, 2, 3], [], seeded(1));
        expect(pairs).toEqual([]);
        expect([...unpairedSeniors].sort()).toEqual([1, 2, 3]);
    });
    it("no seniors → no pairs", () => {
        expect(randomPairing([], [1, 2], seeded(1))).toEqual({ pairs: [], unpairedSeniors: [] });
    });
    it("property: existing juniors count — new ones fill the emptiest seniors first (difference <= 1 where possible)", () => {
        for (let i = 0; i < 300; i++) {
            const rng = seeded(1000 + i);
            const seniors = range(1 + rng(6), 100);
            const juniors = range(rng(10), 500);
            const load = new Map(seniors.map((id) => [id, rng(4)]));
            const before = new Map(load);
            const { pairs, unpairedSeniors } = randomPairing(seniors, juniors, rng, load);
            expect(load).toEqual(before); // ไม่แก้ของที่รับมา
            expect(pairs.map((p) => p.juniorId).sort()).toEqual(juniors);
            const added = counts(pairs);
            const total = seniors.map((id) => load.get(id) + (added.get(id) ?? 0));
            // ใครได้น้องเพิ่ม ต้องไม่ลงเอยมากกว่าคนอื่นเกิน 1 (คนที่มีมากอยู่แล้วได้ 0 จึงไม่นับ)
            for (const id of added.keys())
                expect(load.get(id) + added.get(id) - Math.min(...total)).toBeLessThanOrEqual(1);
            expect([...unpairedSeniors].sort()).toEqual(seniors.filter((_, k) => total[k] === 0));
        }
    });
    it("a senior who already has juniors waits until the others catch up", () => {
        const { pairs, unpairedSeniors } = randomPairing([1, 2, 3], [10, 11], seeded(2), new Map([[1, 2]]));
        expect(pairs.map((p) => p.seniorId).sort()).toEqual([2, 3]);
        expect(unpairedSeniors).toEqual([]);
    });
    it("does not mutate the inputs", () => {
        const s = [3, 1, 2];
        const j = [9, 8, 7, 6];
        randomPairing(s, j, seeded(5));
        expect(s).toEqual([3, 1, 2]);
        expect(j).toEqual([9, 8, 7, 6]);
    });
    it("same seed → same result; the default rng also works", () => {
        expect(randomPairing(range(3), range(7, 10), seeded(9))).toEqual(randomPairing(range(3), range(7, 10), seeded(9)));
        const r = randomPairing(range(3), range(7, 10));
        expect(r.pairs).toHaveLength(7);
    });
    it("actually shuffles (not always the same assignment)", () => {
        const seen = new Set();
        for (let i = 0; i < 30; i++) {
            seen.add(JSON.stringify(randomPairing(range(3), range(6, 10), seeded(i)).pairs));
        }
        expect(seen.size).toBeGreaterThan(5);
    });
});
});

// ---------- ที่นั่งในห้อง + การซ่อนผู้ส่ง (จุดที่ข้อมูลรั่วได้ จึงเทสตรงๆ ด้วย) ----------
describe("rules: seats and hidden sender", () => {
  const now = new Date("2026-12-10T00:00:00.000Z");
  const man = (memberId) => ({ memberId, realName: `คน${memberId}`, nickname: `n${memberId}`, photoKey: null });
  const SENIOR = 1;
  const JUNIOR = 2;
  const FRIEND = 3;
  const room = (over = {}) => ({
    id: 10,
    poolId: 1,
    type: "PAIR",
    closedAt: null,
    pool: { startAt: new Date("2026-12-01"), endAt: new Date("2026-12-20"), revealedAt: null },
    pairing: {
      id: 5,
      seniorId: SENIOR,
      juniorId: JUNIOR,
      senior: { ...man(SENIOR), avatarName: "จิ้งจอก", avatarKey: "fox" },
      junior: man(JUNIOR),
    },
    members: [man(SENIOR), man(JUNIOR)],
    ...over,
  });
  const grant = { id: 7, pairingId: 5, impersonatorId: FRIEND, status: "ACTIVE", expiresAt: new Date("2026-12-11"), impersonator: man(FRIEND) };
  const seat = (id, r = room(), grants = [grant], role = id === JUNIOR ? "JUNIOR" : "SENIOR") =>
    rules.seatFor(r, { id, role }, grants, now);
  const fromFriend = { id: 1, roomId: 10, senderId: FRIEND, grantId: 7, kind: "TEXT", isWhisper: 0, body: "หวัดดี", createdAt: now, sender: man(FRIEND), mission: null };
  const view = (id, r = room()) => rules.messageView(fromFriend, seat(id, r), now);

  it("ใครนั่งไหน · ผู้ชม/คนนอก/สิทธิ์หมดอายุ/ห้องปิด = เข้าไม่ได้", () => {
    expect(seat(SENIOR).seat).toBe("SENIOR");
    expect(seat(JUNIOR)).toMatchObject({ seat: "JUNIOR", grant: null });
    expect(seat(FRIEND).seat).toBe("IMPERSONATOR");
    expect(seat(FRIEND, room(), [])).toBeNull();
    expect(seat(FRIEND, room(), [{ ...grant, expiresAt: now }])).toBeNull();
    expect(seat(FRIEND, room({ closedAt: now }))).toBeNull();
    expect(seat(SENIOR, room(), [grant], "OBSERVER")).toBeNull();
    expect(seat(99)).toBeNull();
  });

  it("น้องก่อนเฉลย: เห็นเป็นอวตาร ไม่มี impersonatedBy / realSender · หลังเฉลยเห็นครบ", () => {
    const before = view(JUNIOR);
    expect(before.sender).toEqual({ as: "AVATAR", avatarName: "จิ้งจอก", avatarKey: "fox" });
    expect(before).not.toHaveProperty("impersonatedBy");
    expect(before).not.toHaveProperty("realSender");
    expect(JSON.stringify(before)).not.toContain(`คน${FRIEND}`);
    const revealed = room({ pool: { ...room().pool, revealedAt: now } });
    const after = rules.messageView(fromFriend, rules.seatFor(revealed, { id: JUNIOR, role: "JUNIOR" }, [], now), now);
    expect(after.impersonatedBy.memberId).toBe(FRIEND);
    expect(after.realSender.memberId).toBe(FRIEND);
  });

  it("พี่เจ้าของเห็นป้ายสวมรอย · คนสวมรอยเห็นเฉพาะของตัวเอง · กระซิบอ่าน/ส่งไม่ได้", () => {
    expect(view(SENIOR).impersonatedBy.memberId).toBe(FRIEND);
    expect(view(FRIEND).impersonatedBy.memberId).toBe(FRIEND);
    expect(rules.canReadWhispers(seat(FRIEND))).toBe(false);
    expect(rules.canWhisperIn(seat(FRIEND))).toBe(false);
    expect(rules.canReadWhispers(seat(JUNIOR))).toBe(true);
  });

  it("หัวห้อง: น้องไม่ได้ pairingId/ตัวจริง/สิทธิ์ · พี่เจ้าของเห็นว่าใครสวมอยู่ · คนสวมรอยไม่เห็นชื่อพี่", () => {
    const junior = rules.roomView(seat(JUNIOR), now);
    expect(junior).toMatchObject({ pairingId: null, counterpart: { as: "AVATAR" }, canWhisper: true });
    expect(junior).not.toHaveProperty("grant");
    expect(junior).not.toHaveProperty("revealedSenior");
    expect(rules.roomView(seat(SENIOR), now).grant.impersonator.memberId).toBe(FRIEND);
    const friend = rules.roomView(seat(FRIEND), now);
    expect(friend).toMatchObject({ mySeat: "IMPERSONATOR", canWhisper: false });
    expect(friend.grant).not.toHaveProperty("impersonator");
  });
});
