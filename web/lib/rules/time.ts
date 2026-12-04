// กฎเรื่องเวลา — ฟังก์ชันล้วน ไม่แตะฐานข้อมูล รับ `now` เป็นพารามิเตอร์เสมอ
// (เพื่อให้ test จำลอง "ครบ 24 ชม." หรือ "ถึงวันเฉลย" ได้ทันทีโดยไม่ต้องรอจริง)

export type PoolTimes = { startAt: Date; endAt: Date; revealedAt: Date | null };
export type PoolPhase = "UPCOMING" | "RUNNING" | "REVEALED";

export const HOUR_MS = 3_600_000;
const BANGKOK_OFFSET_MS = 7 * HOUR_MS; // ไทยเป็น UTC+7 ตลอดปี ไม่มี DST

/** บวกชั่วโมงโดยไม่แก้ Date เดิม */
export function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * HOUR_MS);
}

/** เวลาเฉลย = ที่ผู้ดูแลกดเฉลยไว้ ถ้าไม่มีก็คือเวลาสิ้นสุดบ้าน */
export function revealTime(pool: PoolTimes): Date {
  return pool.revealedAt ?? pool.endAt;
}

/** เฉลยแล้ว = ผู้ดูแลกดเฉลยแล้ว หรือถึงเวลาสิ้นสุดบ้านแล้ว (คำนวณตอนอ่าน ไม่ต้องมี cron) */
export function isRevealed(pool: PoolTimes, now: Date): boolean {
  return pool.revealedAt != null || now.getTime() >= pool.endAt.getTime();
}

/** UPCOMING (ก่อนเริ่ม) → RUNNING → REVEALED · เฉลยชนะทุกอย่าง แม้ยังไม่ถึงเวลาเริ่ม */
export function poolPhase(pool: PoolTimes, now: Date): PoolPhase {
  if (isRevealed(pool, now)) return "REVEALED";
  if (now.getTime() < pool.startAt.getTime()) return "UPCOMING";
  return "RUNNING";
}

/** วันที่ตามเวลาไทย เช่น "2026-12-04" — ใช้นับเพดานแต้มต่อวัน */
export function bangkokDayKey(now: Date): string {
  if (Number.isNaN(now.getTime())) throw new RangeError("Invalid date");
  return new Date(now.getTime() + BANGKOK_OFFSET_MS).toISOString().slice(0, 10);
}

/** ช่วงเวลา [เที่ยงคืนไทยของวันนี้, เที่ยงคืนไทยวันถัดไป) เป็น UTC — ใช้ query "วันนี้" ในฐานข้อมูล */
export function bangkokDayRange(now: Date): { start: Date; end: Date } {
  const key = bangkokDayKey(now); // throw ถ้าวันที่ไม่ถูกต้อง
  const start = new Date(new Date(`${key}T00:00:00.000Z`).getTime() - BANGKOK_OFFSET_MS);
  return { start, end: new Date(start.getTime() + 24 * HOUR_MS) };
}
