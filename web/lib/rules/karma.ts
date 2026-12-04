// คะแนนวิบากกรรม — ⚠️ ตารางนี้คือ "ร่าง" เจ้าของเป็นคนเคาะ แก้ที่ไฟล์นี้ไฟล์เดียว (spec หัวข้อ 7)
import type { PoolPhase } from "./time";

export const KARMA_TYPES = [
  "MESSAGE",
  "POST",
  "MISSION_GIVER",
  "MISSION_DOER",
  "IMPERSONATOR",
  "GRANTER",
] as const;
export type KarmaTypeName = (typeof KARMA_TYPES)[number]; // ต้องตรงกับ enum KarmaType ใน schema (มี test เทียบ)

/** points = แต้มต่อครั้ง · dailyCap = จำนวนครั้งสูงสุดต่อวัน (วันตามเวลาไทย) */
export const KARMA_RULES: Record<KarmaTypeName, { points: number; dailyCap: number }> = {
  MESSAGE: { points: 1, dailyCap: 10 }, // กระซิบไม่เรียกเลย
  POST: { points: 2, dailyCap: 3 },
  MISSION_GIVER: { points: 25, dailyCap: 2 },
  MISSION_DOER: { points: 25, dailyCap: 2 },
  IMPERSONATOR: { points: 10, dailyCap: 1 },
  GRANTER: { points: 10, dailyCap: 1 },
};

/** น้องได้เฉพาะแชท + โพสต์ · พี่ได้ทุกชนิด · ผู้ชมไม่ได้เลย (spec 3, 7) */
const JUNIOR_TYPES: readonly KarmaTypeName[] = ["MESSAGE", "POST"];

export type KarmaRole = "SENIOR" | "JUNIOR" | "OBSERVER";
export type CanEarnResult = { ok: true; points: number } | { ok: false; reason: "WHISPER" | "PHASE" | "ROLE" | "CAP" };

export function maxPerDay(type: KarmaTypeName): number {
  const r = KARMA_RULES[type];
  return r.points * r.dailyCap;
}

/** ตัดสินว่าเหตุการณ์นี้ควรได้แต้มไหม — countedToday = จำนวน event ชนิดนี้ของคนนี้ในวันนี้ที่บันทึกแล้ว */
export function canEarn(input: {
  type: KarmaTypeName;
  countedToday: number;
  phase: PoolPhase;
  role: KarmaRole;
  isWhisper?: boolean;
}): CanEarnResult {
  if (input.isWhisper) return { ok: false, reason: "WHISPER" };
  if (input.phase !== "RUNNING") return { ok: false, reason: "PHASE" };
  if (input.role === "OBSERVER" || (input.role === "JUNIOR" && !JUNIOR_TYPES.includes(input.type))) {
    return { ok: false, reason: "ROLE" };
  }
  const rule = KARMA_RULES[input.type];
  if (input.countedToday >= rule.dailyCap) return { ok: false, reason: "CAP" };
  return { ok: true, points: rule.points };
}

/** กันปั่นแต้มภารกิจ: คู่ (เจ้าของ, คนทำ) เดิมได้ภารกิจละ 1 ครั้งต่อวัน — ส่ง pair ที่นับไปแล้ววันนี้เข้ามา */
export function missionPairAlreadyCounted(
  todayPairs: readonly { giverId: number; doerId: number }[],
  pair: { giverId: number; doerId: number },
): boolean {
  return todayPairs.some((p) => p.giverId === pair.giverId && p.doerId === pair.doerId);
}

/** คำใบ้ระดับ 1 ปลดที่ 50 แต้ม ระดับ 2 ที่ 100 แต้ม (คะแนนของน้องเอง) */
export const HINT_THRESHOLDS: Record<1 | 2, number> = { 1: 50, 2: 100 };

/** หลังเฉลยปลดทั้งหมด */
export function hintUnlocked(level: 1 | 2, score: number, revealed: boolean): boolean {
  return revealed || score >= HINT_THRESHOLDS[level];
}

/**
 * จัดอันดับ: คะแนนมาก → น้อย · คะแนนเท่ากันได้อันดับเดียวกัน แล้วอันดับถัดไปข้าม (1, 2, 2, 4)
 * ในกลุ่มที่เท่ากันเรียงตาม id (เข้าบ้านก่อนอยู่ก่อน) ให้ผลเหมือนเดิมทุกครั้งที่เรียก
 */
export function rankByScore<T extends { id: number; score: number }>(rows: readonly T[]): (T & { rank: number })[] {
  const sorted = [...rows].sort((a, b) => b.score - a.score || a.id - b.id);
  let rank = 0;
  return sorted.map((row, i) => {
    if (i === 0 || row.score < sorted[i - 1].score) rank = i + 1;
    return { ...row, rank };
  });
}
