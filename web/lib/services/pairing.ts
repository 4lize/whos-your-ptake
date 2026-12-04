import type { Db } from "@/lib/db";
import { db } from "@/lib/db";
import type { PairingTable, PairingView } from "@/lib/contracts/pairings";
import { conflict, forbidden, isPrismaError, notFound, badRequest } from "@/lib/http";
import { randomPairing } from "@/lib/rules/pairing";
import { isRevealed, poolPhase, type PoolTimes } from "@/lib/rules/time";
import { memberRowSelect, toMemberView } from "@/lib/views/member-view";

type PoolCtx = PoolTimes & { id: number };
type Viewer = { id: number; role: string; isAdmin: boolean };

const pairingSelect = {
  id: true,
  room: { select: { id: true } },
  senior: { select: memberRowSelect },
  junior: { select: memberRowSelect },
} as const;

/** สร้างคู่ + ห้องคู่ + สมาชิกห้อง 2 แถว (ต้องเรียกใน transaction) */
async function createPairing(tx: Db, poolId: number, seniorId: number, juniorId: number) {
  const pairing = await tx.pairing.create({
    data: { poolId, seniorId, juniorId, activeJuniorId: juniorId },
  });
  await tx.chatRoom.create({
    data: {
      poolId,
      type: "PAIR",
      pairingId: pairing.id,
      members: { create: [{ memberId: seniorId }, { memberId: juniorId }] },
    },
  });
  return pairing;
}

/**
 * ปิดคู่ที่ใช้งานอยู่ (spec 5.5):
 * - ก่อนเริ่ม: ลบทิ้ง (ยังไม่มีแชท/สิทธิ์สวมรอย; คำใบ้ที่เขียนไว้หายด้วย)
 * - หลังเริ่ม: คู่จบ (endedAt, activeJuniorId=null), ห้องปิด (อ่านได้ ส่งไม่ได้), สิทธิ์สวมรอยของคู่นั้นจบ PAIR_CHANGED
 */
async function closePairing(tx: Db, pairingId: number, phase: string, now: Date) {
  if (phase === "UPCOMING") {
    await tx.pairing.delete({ where: { id: pairingId } }); // cascade: room, hints, grants
    return;
  }
  await tx.pairing.update({ where: { id: pairingId }, data: { endedAt: now, activeJuniorId: null } });
  await tx.chatRoom.updateMany({ where: { pairingId }, data: { closedAt: now } });
  await tx.impersonationGrant.updateMany({
    where: { pairingId, status: { in: ["PENDING", "ACTIVE"] } },
    data: { status: "ENDED", endReason: "PAIR_CHANGED", endedAt: now, activePairingId: null },
  });
}

function assertCanChangePairs(pool: PoolCtx, now: Date) {
  if (isRevealed(pool, now)) throw conflict("เฉลยแล้ว จับคู่ไม่ได้อีก", "POOL_REVEALED");
}

/** ตารางคู่ active + คนรอจับคู่ — ผู้ดูแลเห็นเสมอ, คนอื่นเห็นหลังเฉลย */
export async function getPairingTable(
  client: Db,
  pool: PoolCtx,
  viewer: Viewer,
  now: Date,
): Promise<PairingTable> {
  const revealed = isRevealed(pool, now);
  if (!viewer.isAdmin && !revealed) throw forbidden("ดูตารางคู่ได้หลังวันเฉลยเท่านั้น", "PAIRING_HIDDEN");

  const [pairings, members] = await Promise.all([
    client.pairing.findMany({
      where: { poolId: pool.id, activeJuniorId: { not: null } },
      select: pairingSelect,
      orderBy: { id: "asc" },
    }),
    client.poolMember.findMany({
      where: { poolId: pool.id, status: "ACTIVE", role: { in: ["SENIOR", "JUNIOR"] } },
      select: memberRowSelect,
      orderBy: { id: "asc" },
    }),
  ]);
  const pairedSeniors = new Set(pairings.map((p) => p.senior.id));
  const pairedJuniors = new Set(pairings.map((p) => p.junior.id));
  return {
    pairings: pairings.map((p) => toPairingView(p, viewer, revealed)),
    unpairedSeniors: members
      .filter((m) => m.role === "SENIOR" && !pairedSeniors.has(m.id))
      .map((m) => toMemberView(m, viewer, revealed)),
    unpairedJuniors: members
      .filter((m) => m.role === "JUNIOR" && !pairedJuniors.has(m.id))
      .map((m) => toMemberView(m, viewer, revealed)),
  };
}

function toPairingView(
  p: {
    id: number;
    room: { id: number } | null;
    senior: Parameters<typeof toMemberView>[0];
    junior: Parameters<typeof toMemberView>[0];
  },
  viewer: Viewer,
  revealed: boolean,
): PairingView {
  return {
    id: p.id,
    roomId: p.room?.id ?? null,
    senior: toMemberView(p.senior, viewer, revealed),
    junior: toMemberView(p.junior, viewer, revealed),
  };
}

/** สุ่มจับคู่ — ก่อนเริ่มเท่านั้น; คู่เดิมไม่ถูกแตะ สุ่มเฉพาะน้องที่ยังไม่มีคู่ (ผู้ชมไม่ถูกสุ่ม) */
export async function randomize(client: typeof db, pool: PoolCtx, viewer: Viewer, now: Date) {
  if (poolPhase(pool, now) !== "UPCOMING") {
    throw conflict("สุ่มจับคู่ได้ก่อนเวลาเริ่มกิจกรรมเท่านั้น", "PAIRING_LOCKED");
  }
  await client.$transaction(async (tx) => {
    const [members, active] = await Promise.all([
      tx.poolMember.findMany({
        where: { poolId: pool.id, status: "ACTIVE", role: { in: ["SENIOR", "JUNIOR"] } },
        select: { id: true, role: true },
      }),
      tx.pairing.findMany({
        where: { poolId: pool.id, activeJuniorId: { not: null } },
        select: { seniorId: true, juniorId: true },
      }),
    ]);
    const paired = new Set(active.map((p) => p.juniorId));
    const load = new Map<number, number>();
    for (const p of active) load.set(p.seniorId, (load.get(p.seniorId) ?? 0) + 1);
    const plan = randomPairing(
      members.filter((m) => m.role === "SENIOR").map((m) => m.id),
      members.filter((m) => m.role === "JUNIOR" && !paired.has(m.id)).map((m) => m.id),
      undefined,
      load,
    );
    for (const pair of plan.pairs) await createPairing(tx, pool.id, pair.seniorId, pair.juniorId);
  });
  return getPairingTable(client, pool, viewer, now);
}

/** จับ/ย้ายด้วยมือ — น้องมีคู่อยู่แล้ว: ก่อนเริ่มลบคู่เดิม, หลังเริ่มคู่เดิมจบ (ทั้งหมดใน transaction เดียว) */
export async function pairManually(
  client: typeof db,
  pool: PoolCtx,
  viewer: Viewer,
  input: { seniorId: number; juniorId: number },
  now: Date,
) {
  assertCanChangePairs(pool, now);
  const phase = poolPhase(pool, now);
  try {
    const pairingId = await client.$transaction(async (tx) => {
      const [senior, junior] = await Promise.all([
        tx.poolMember.findFirst({ where: { id: input.seniorId, poolId: pool.id, status: "ACTIVE" } }),
        tx.poolMember.findFirst({ where: { id: input.juniorId, poolId: pool.id, status: "ACTIVE" } }),
      ]);
      if (!senior || !junior) throw notFound("ไม่พบสมาชิกในบ้านนี้", "MEMBER_NOT_FOUND");
      if (senior.role !== "SENIOR") throw badRequest("คนที่เลือกเป็นพี่ต้องมีบทบาทพี่เทค", "NOT_A_SENIOR");
      if (junior.role !== "JUNIOR") throw badRequest("คนที่เลือกเป็นน้องต้องมีบทบาทน้องเทค", "NOT_A_JUNIOR");

      const current = await tx.pairing.findFirst({
        where: { poolId: pool.id, juniorId: junior.id, activeJuniorId: { not: null } },
      });
      if (current) {
        if (current.seniorId === senior.id) throw conflict("คู่นี้จับกันอยู่แล้ว", "ALREADY_PAIRED");
        await closePairing(tx, current.id, phase, now);
      }
      return (await createPairing(tx, pool.id, senior.id, junior.id)).id;
    });
    const row = await client.pairing.findUniqueOrThrow({ where: { id: pairingId }, select: pairingSelect });
    return toPairingView(row, viewer, isRevealed(pool, now));
  } catch (err) {
    // สองคนกดจับน้องคนเดียวพร้อมกัน: unique(activeJuniorId) กันไว้
    if (isPrismaError(err, "P2002")) throw conflict("น้องคนนี้เพิ่งถูกจับคู่ ลองใหม่อีกครั้ง", "PAIRING_CONFLICT");
    throw err;
  }
}

/** ยกเลิกคู่ — ก่อนเริ่มลบ, หลังเริ่มจบคู่ (แชทเก่ายังอยู่) */
export async function unpair(client: typeof db, pool: PoolCtx, pairingId: number, now: Date) {
  assertCanChangePairs(pool, now);
  const phase = poolPhase(pool, now);
  await client.$transaction(async (tx) => {
    const pairing = await tx.pairing.findFirst({ where: { id: pairingId, poolId: pool.id } });
    if (!pairing) throw notFound("ไม่พบคู่นี้", "PAIRING_NOT_FOUND");
    if (pairing.endedAt) throw conflict("คู่นี้จบไปแล้ว", "PAIRING_ENDED");
    await closePairing(tx, pairing.id, phase, now);
  });
}
