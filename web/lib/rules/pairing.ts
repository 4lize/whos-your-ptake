// สุ่มจับคู่ (spec 5.5) — ฟังก์ชันล้วน รับตัวสุ่มเป็นพารามิเตอร์ ให้ test ใช้ seed ได้
import { randomInt } from "node:crypto";

export type Rng = (maxExclusive: number) => number;
export type PairPlan = {
  pairs: { seniorId: number; juniorId: number }[];
  unpairedSeniors: number[];
};

/** Fisher–Yates · คืนอาร์เรย์ใหม่ ไม่แก้ของเดิม */
export function shuffle<T>(items: readonly T[], rng: Rng = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * สุ่มลำดับพี่และน้อง แล้วแจกน้องให้พี่วนรอบ (round-robin)
 * → จำนวนน้องต่อพี่ต่างกันไม่เกิน 1 · ถ้าพี่มากกว่าน้อง พี่ที่เหลือไม่มีคู่ (unpairedSeniors)
 */
export function randomPairing(
  seniorIds: readonly number[],
  juniorIds: readonly number[],
  rng: Rng = randomInt,
): PairPlan {
  const seniors = shuffle(seniorIds, rng);
  const juniors = shuffle(juniorIds, rng);
  if (seniors.length === 0) return { pairs: [], unpairedSeniors: [] };
  const pairs = juniors.map((juniorId, i) => ({ seniorId: seniors[i % seniors.length], juniorId }));
  const paired = new Set(pairs.map((p) => p.seniorId));
  return { pairs, unpairedSeniors: seniors.filter((id) => !paired.has(id)) };
}
