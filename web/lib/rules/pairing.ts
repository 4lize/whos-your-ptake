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
 * สุ่มลำดับพี่และน้อง แล้วแจกน้องทีละคนให้พี่ที่มีน้องน้อยที่สุด
 * load = จำนวนน้องที่พี่แต่ละคนมีอยู่แล้ว (คู่เดิมไม่ถูกแตะ) · juniorIds = เฉพาะน้องที่ยังไม่มีคู่
 * → จำนวนน้องต่อพี่ต่างกันไม่เกิน 1 เท่าที่ทำได้ · unpairedSeniors = พี่ที่ยังไม่มีน้องเลย
 */
export function randomPairing(
  seniorIds: readonly number[],
  juniorIds: readonly number[],
  rng: Rng = randomInt,
  load: ReadonlyMap<number, number> = new Map(),
): PairPlan {
  const seniors = shuffle(seniorIds, rng);
  const juniors = shuffle(juniorIds, rng);
  if (seniors.length === 0) return { pairs: [], unpairedSeniors: [] };
  const total = new Map(seniors.map((id) => [id, load.get(id) ?? 0]));
  const pairs = juniors.map((juniorId) => {
    // เสมอกัน → คนที่มาก่อนในลำดับที่สุ่มไว้
    const seniorId = seniors.reduce((best, id) => (total.get(id)! < total.get(best)! ? id : best));
    total.set(seniorId, total.get(seniorId)! + 1);
    return { seniorId, juniorId };
  });
  return { pairs, unpairedSeniors: seniors.filter((id) => total.get(id) === 0) };
}
