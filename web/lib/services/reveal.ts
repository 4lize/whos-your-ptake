import type { Db } from "@/lib/db";
import type { RevealResponse, RevealResult } from "@/lib/contracts/reveal";
import { badRequest, conflict } from "@/lib/http";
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
