import type { Db } from "@/lib/db";
import type { RevealResponse, RevealResult, UnrevealInput } from "@/lib/contracts/reveal";
import { badRequest, conflict } from "@/lib/http";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { checkUnreveal, type UnrevealError } from "@/lib/rules/pool";
import { PENDING_TTL_MS } from "@/lib/rules/impersonation";
import { isRevealed, revealTime, type PoolTimes } from "@/lib/rules/time";
import { toPoolView } from "@/lib/views/pool-view";
import { personSelect, toPersonRef, type PersonRow } from "@/lib/views/post-view";

type Pool = PoolTimes & { id: number; name: string; description: string; createdAt: Date };

const ALREADY = () => conflict("บ้านนี้เฉลยไปแล้ว", "ALREADY_REVEALED");

/**
 * กดปุ่มเฉลย (ผู้เรียกตรวจว่าเป็นผู้ดูแลแล้ว) — ตั้ง revealedAt อย่างเดียว
 * ทุกอย่างที่เหลือ (สิทธิ์สวมรอยหมด, อวตารเปิด, คำใบ้ปลด ...) คำนวณตอนอ่านจาก isRevealed ไม่ต้องไล่แก้ข้อมูล
 */
export async function revealNow(client: Db, pool: Pool, confirmName: string, now: Date): Promise<RevealResponse> {
  if (isRevealed(pool, now)) throw ALREADY();
  if (confirmName !== pool.name) throw badRequest("ชื่อบ้านที่พิมพ์ไม่ตรง", "CONFIRM_NAME_MISMATCH");
  // มีเงื่อนไข revealedAt: null → กดพร้อมกันสองครั้ง สำเร็จได้ครั้งเดียว
  const updated = await client.pool.updateMany({
    where: { id: pool.id, revealedAt: null },
    data: { revealedAt: now },
  });
  if (updated.count !== 1) throw ALREADY();
  return { pool: toPoolView({ ...pool, revealedAt: now }, now) };
}

const UNREVEAL_ERRORS: Record<UnrevealError, () => Error> = {
  NOT_REVEALED: () => conflict("บ้านนี้ยังไม่เฉลย", "NOT_REVEALED"),
  END_REQUIRED: () => badRequest("เลยเวลาสิ้นสุดแล้ว ต้องตั้งเวลาสิ้นสุดใหม่ในอนาคตด้วย", "END_REQUIRED"),
  END_IN_PAST: () => badRequest("เวลาสิ้นสุดต้องอยู่ในอนาคต", "END_IN_PAST"),
  BAD_RANGE: () => badRequest("เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด", "BAD_DATES"),
};

/**
 * ผู้ดูแลยกเลิกเฉลย (ผู้เรียกตรวจว่าเป็นผู้ดูแลแล้ว) — ล้าง revealedAt (+ ตั้ง endAt ใหม่ถ้าจำเป็น)
 * สิทธิ์สวมรอยที่ยัง PENDING/ACTIVE ในแถว จะ "ฟื้น" ทันทีที่ isRevealed เป็นเท็จ (ระบบคำนวณตอนอ่าน) จึงต้องปิดแถวพวกนั้นในธุรกรรมเดียวกัน:
 * หมดอายุตัวเองก่อนเฉลยแล้ว = EXPIRED · ที่เหลือ = REVEAL · คืน slot activePairingId ด้วย
 * คำทาย คำใบ้ คะแนน ข้อความ ไม่แตะ
 * where ของ updateMany ยึดแถวบ้านที่อ่านมา (revealedAt + endAt) → ถ้าระหว่างนี้มีใครแก้ จะได้ 0 แถว = 409 NOT_REVEALED
 */
export async function unrevealPool(
  client: PrismaClient,
  pool: Pool,
  input: UnrevealInput,
  now: Date,
): Promise<RevealResponse> {
  const check = checkUnreveal(pool, input.endAt ? new Date(input.endAt) : undefined, now);
  if (!check.ok) throw UNREVEAL_ERRORS[check.reason]();

  const revealedAt = revealTime(pool); // เวลาที่เฉลยจริง (กดปุ่ม หรือวันจบเดิม)
  const updated = await client.$transaction(async (tx) => {
    const r = await tx.pool.updateMany({
      where: { id: pool.id, revealedAt: pool.revealedAt, endAt: pool.endAt },
      data: { revealedAt: null, ...(check.endAt ? { endAt: check.endAt } : {}) },
    });
    if (r.count !== 1) throw UNREVEAL_ERRORS.NOT_REVEALED();

    const open = await tx.impersonationGrant.findMany({
      where: { poolId: pool.id, status: { in: ["PENDING", "ACTIVE"] } },
      select: { id: true, status: true, requestedAt: true, expiresAt: true },
    });
    for (const g of open) {
      const expiredBefore =
        g.status === "ACTIVE"
          ? g.expiresAt != null && g.expiresAt.getTime() <= revealedAt.getTime()
          : g.requestedAt.getTime() + PENDING_TTL_MS <= revealedAt.getTime();
      await tx.impersonationGrant.update({
        where: { id: g.id },
        data: {
          status: "ENDED",
          endReason: expiredBefore ? "EXPIRED" : "REVEAL",
          endedAt: expiredBefore && g.status === "ACTIVE" && g.expiresAt ? g.expiresAt : revealedAt,
          activePairingId: null,
        },
      });
    }
    return tx.pool.findUniqueOrThrow({ where: { id: pool.id } });
  });
  return { pool: toPoolView(updated, now) };
}

const seniorSelect = { ...personSelect, avatarName: true, avatarKey: true } as const;
type SeniorRow = PersonRow & { avatarName: string | null; avatarKey: string | null };
const toRevealedSenior = (s: SeniorRow) => ({ ...toPersonRef(s), avatarName: s.avatarName, avatarKey: s.avatarKey });

/** หน้าผลเฉลย — สร้างข้อมูลหลังเฉลยเท่านั้น (ก่อนเฉลยไม่ query อะไรเลย) */
export async function getResult(client: Db, pool: Pool, now: Date): Promise<RevealResult> {
  if (!isRevealed(pool, now)) throw conflict("ยังไม่ถึงวันเฉลย", "NOT_REVEALED");
  const [pairs, impersonations] = await Promise.all([listPairs(client, pool.id), listImpersonations(client, pool.id)]);
  return { revealedAt: revealTime(pool).toISOString(), pairs, impersonations };
}

/** คู่ที่ยังใช้งาน ณ วันเฉลย (หลังเฉลยย้ายคู่ไม่ได้) + คำทายของน้อง */
async function listPairs(client: Db, poolId: number): Promise<RevealResult["pairs"]> {
  const rows = await client.pairing.findMany({
    where: { poolId, activeJuniorId: { not: null } },
    select: {
      id: true,
      seniorId: true,
      senior: { select: seniorSelect },
      junior: {
        select: {
          ...personSelect,
          guess: { select: { guessedSeniorId: true, guessedSenior: { select: personSelect } } },
        },
      },
    },
    orderBy: { id: "asc" },
  });
  return rows.map((p) => ({
    pairingId: p.id,
    senior: toRevealedSenior(p.senior),
    junior: toPersonRef(p.junior),
    guess: p.junior.guess
      ? {
          guessed: toPersonRef(p.junior.guess.guessedSenior),
          correct: p.junior.guess.guessedSeniorId === p.seniorId,
        }
      : null,
  }));
}

/** นับข้อความสวมรอยต่อ (คนสวมรอย, ห้อง) — รวมคู่ที่จบไปแล้วด้วย เพราะข้อความเกิดขึ้นจริง */
async function listImpersonations(client: Db, poolId: number): Promise<RevealResult["impersonations"]> {
  const counts = await client.message.groupBy({
    by: ["grantId"],
    where: { grantId: { not: null }, room: { poolId } },
    _count: { _all: true },
  });
  if (counts.length === 0) return [];
  const grants = await client.impersonationGrant.findMany({
    where: { id: { in: counts.map((c) => c.grantId!) } },
    select: {
      id: true,
      pairingId: true,
      impersonatorId: true,
      impersonator: { select: personSelect },
      pairing: {
        select: {
          senior: { select: seniorSelect },
          junior: { select: personSelect },
          room: { select: { id: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  });

  const countOf = new Map(counts.map((c) => [c.grantId, c._count._all]));
  const rows = new Map<string, RevealResult["impersonations"][number]>();
  for (const g of grants) {
    const key = `${g.pairingId}:${g.impersonatorId}`;
    const row = rows.get(key) ?? {
      roomId: g.pairing.room!.id, // มีข้อความได้แปลว่าคู่นี้มีห้อง
      impersonator: toPersonRef(g.impersonator),
      owner: toRevealedSenior(g.pairing.senior),
      junior: toPersonRef(g.pairing.junior),
      messageCount: 0,
    };
    row.messageCount += countOf.get(g.id) ?? 0;
    rows.set(key, row);
  }
  return [...rows.values()];
}
