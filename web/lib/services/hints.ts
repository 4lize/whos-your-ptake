import type { Db } from "@/lib/db";
import type { HintsResponse, PutHintResponse } from "@/lib/contracts/hints";
import { conflict, forbidden, notFound } from "@/lib/http";
import { HINT_THRESHOLDS, hintUnlocked } from "@/lib/rules/karma";
import { isRevealed, type PoolTimes } from "@/lib/rules/time";
import { personSelect, toPersonRef } from "@/lib/views/post-view";
import { getScore } from "./karma";

type Pool = PoolTimes & { id: number };
type Member = { id: number; role: string };
const LEVELS = [1, 2] as const;

// ไม่บอกว่าคู่นี้มีอยู่ไหม ถ้าคนถามไม่ใช่พี่ของคู่ (id ของคู่เป็นความลับก่อนวันเฉลย)
const PAIRING_NOT_FOUND = () => notFound("ไม่พบคู่นี้", "PAIRING_NOT_FOUND");

/** เขียน/แก้คำใบ้ — เฉพาะพี่ของคู่ที่ยังใช้งาน ก่อนวันเฉลย (เขียนก่อนกิจกรรมเริ่มได้) */
export async function upsertHint(
  client: Db,
  userId: number,
  pairingId: number,
  level: 1 | 2,
  body: string,
  now: Date,
): Promise<PutHintResponse> {
  const pairing = await client.pairing.findUnique({
    where: { id: pairingId },
    select: { poolId: true, seniorId: true, activeJuniorId: true, pool: true },
  });
  if (!pairing) throw PAIRING_NOT_FOUND();
  const me = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId: pairing.poolId, userId } },
    select: { id: true, status: true },
  });
  if (!me || me.status !== "ACTIVE" || me.id !== pairing.seniorId) throw PAIRING_NOT_FOUND();
  if (isRevealed(pairing.pool, now)) throw conflict("เฉลยแล้ว แก้คำใบ้ไม่ได้", "POOL_REVEALED");
  if (pairing.activeJuniorId === null) throw conflict("คู่นี้จบไปแล้ว", "PAIRING_ENDED");

  const hint = await client.hint.upsert({
    where: { pairingId_level: { pairingId, level } },
    create: { pairingId, level, body },
    update: { body },
    select: { body: true, updatedAt: true },
  });
  return { hint: { pairingId, level, body: hint.body, updatedAt: hint.updatedAt.toISOString() } };
}

/** รายการคำใบ้ตามบทบาท (ผู้ชม = 403) */
export async function listHints(client: Db, pool: Pool, member: Member, now: Date): Promise<HintsResponse> {
  const revealed = isRevealed(pool, now);
  if (member.role === "JUNIOR") return juniorHints(client, member.id, revealed);
  if (member.role === "SENIOR") return seniorHints(client, pool.id, member.id, revealed);
  throw forbidden("ผู้ชมไม่มีคำใบ้", "NO_HINTS_FOR_OBSERVER");
}

/** ฝั่งน้อง — ข้อความที่ยังล็อกอยู่ "ไม่ถูกใส่ลงคำตอบเลย" (เปิด DevTools ก็ไม่เห็น) และไม่มีอะไรบอกตัวพี่ */
async function juniorHints(client: Db, juniorId: number, revealed: boolean): Promise<HintsResponse> {
  const [score, pairing] = await Promise.all([
    getScore(client, juniorId),
    client.pairing.findUnique({
      where: { activeJuniorId: juniorId },
      select: { hints: { select: { level: true, body: true } } },
    }),
  ]);
  if (!pairing) return { role: "JUNIOR", score, hints: [] };
  return {
    role: "JUNIOR",
    score,
    hints: LEVELS.map((level) => {
      const body = pairing.hints.find((h) => h.level === level)?.body;
      const unlocked = hintUnlocked(level, score, revealed);
      return {
        level,
        threshold: HINT_THRESHOLDS[level],
        written: body !== undefined,
        unlocked,
        ...(unlocked && body !== undefined ? { body } : {}),
      };
    }),
  };
}

/** ฝั่งพี่ — น้องของฉันทุกคน + คำใบ้ที่ฉันเขียน + น้องเปิดอ่านได้แล้วหรือยัง */
async function seniorHints(
  client: Db,
  poolId: number,
  seniorId: number,
  revealed: boolean,
): Promise<HintsResponse> {
  const pairings = await client.pairing.findMany({
    where: { poolId, seniorId, activeJuniorId: { not: null } },
    select: { id: true, junior: { select: personSelect }, hints: { select: { level: true, body: true } } },
    orderBy: { id: "asc" },
  });
  const juniors = await Promise.all(
    pairings.map(async (p) => {
      const score = await getScore(client, p.junior.id);
      return {
        pairingId: p.id,
        junior: toPersonRef(p.junior),
        score,
        hints: LEVELS.map((level) => {
          const body = p.hints.find((h) => h.level === level)?.body ?? null;
          return {
            level,
            threshold: HINT_THRESHOLDS[level],
            written: body !== null,
            unlocked: hintUnlocked(level, score, revealed),
            body,
          };
        }),
      };
    }),
  );
  return { role: "SENIOR", juniors };
}
