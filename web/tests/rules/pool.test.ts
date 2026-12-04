import { describe, expect, it } from "vitest";
import { checkPoolDates } from "@/lib/rules/pool";

const at = (day: number) => new Date(Date.UTC(2026, 7, day));
const pool = { startAt: at(10), endAt: at(20), revealedAt: null as Date | null };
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
