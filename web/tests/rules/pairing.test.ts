import { describe, expect, it } from "vitest";
import { randomPairing, shuffle } from "@/lib/rules/pairing";

const range = (n: number, from = 1) => Array.from({ length: n }, (_, i) => i + from);

// deterministic rng (mulberry32) shaped like crypto.randomInt(max)
function seeded(seed: number) {
  let a = seed >>> 0;
  return (max: number) => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * max);
  };
}

function counts(pairs: { seniorId: number }[]) {
  const m = new Map<number, number>();
  for (const p of pairs) m.set(p.seniorId, (m.get(p.seniorId) ?? 0) + 1);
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
    const maxes: number[] = [];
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
      const total = seniors.map((id) => load.get(id)! + (added.get(id) ?? 0));
      // ใครได้น้องเพิ่ม ต้องไม่ลงเอยมากกว่าคนอื่นเกิน 1 (คนที่มีมากอยู่แล้วได้ 0 จึงไม่นับ)
      for (const id of added.keys()) expect(load.get(id)! + added.get(id)! - Math.min(...total)).toBeLessThanOrEqual(1);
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
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      seen.add(JSON.stringify(randomPairing(range(3), range(6, 10), seeded(i)).pairs));
    }
    expect(seen.size).toBeGreaterThan(5);
  });
});
