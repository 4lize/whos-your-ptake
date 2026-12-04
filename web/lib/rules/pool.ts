// กฎการแก้วันเริ่ม/สิ้นสุดของบ้าน (spec 6.2, 5.4) — ฟังก์ชันล้วน
import { isRevealed, type PoolTimes } from "./time";

export type PoolDates = { startAt?: Date; endAt?: Date };
export type PoolDatesError = "REVEALED" | "STARTED" | "END_IN_PAST" | "BAD_RANGE";
export type PoolDatesCheck = { ok: true; changes: PoolDates } | { ok: false; reason: PoolDatesError };

/**
 * ค่าที่ส่งมาเท่าเดิม = ไม่ได้แก้ (หน้าเว็บส่งทั้งฟอร์มกลับมาได้)
 * - เฉลยแล้ว: แก้วันไม่ได้ (กันย้อนการเฉลย)
 * - startAt: แก้ได้ก่อนเริ่มเท่านั้น (ตั้งเป็นอดีต = เริ่มทันที)
 * - endAt: ต้องอยู่ในอนาคต ไม่งั้นเท่ากับเฉลยโดยไม่ตั้งใจ
 */
export function checkPoolDates(pool: PoolTimes, wanted: PoolDates, now: Date): PoolDatesCheck {
  const changes: PoolDates = {};
  if (wanted.startAt && wanted.startAt.getTime() !== pool.startAt.getTime()) changes.startAt = wanted.startAt;
  if (wanted.endAt && wanted.endAt.getTime() !== pool.endAt.getTime()) changes.endAt = wanted.endAt;
  if (!changes.startAt && !changes.endAt) return { ok: true, changes };

  if (isRevealed(pool, now)) return { ok: false, reason: "REVEALED" };
  if (changes.startAt && now.getTime() >= pool.startAt.getTime()) return { ok: false, reason: "STARTED" };
  if (changes.endAt && changes.endAt.getTime() <= now.getTime()) return { ok: false, reason: "END_IN_PAST" };
  if ((changes.startAt ?? pool.startAt).getTime() >= (changes.endAt ?? pool.endAt).getTime()) {
    return { ok: false, reason: "BAD_RANGE" };
  }
  return { ok: true, changes };
}
