import { db, type Db } from "@/lib/db";
import type { GrantView } from "@/lib/contracts/grants";
import { requireMember } from "@/lib/auth/require";
import { ApiError, badRequest, conflict, forbidden, isPrismaError, notFound } from "@/lib/http";
import {
  grantComputedStatus, grantExpiresAt, isGrantActive, isPendingExpired,
} from "@/lib/rules/impersonation";
import { poolPhase, type PoolTimes } from "@/lib/rules/time";
import { personSelect, toPersonRef } from "@/lib/views/post-view";

// วงจรชีวิตสิทธิ์สวมรอย (spec 5.2): PENDING → ACTIVE → ENDED / DECLINED
// ไม่มี job เบื้องหลัง: "หมดเวลา" ตัดสินตอนอ่านจาก expiresAt + วันเฉลย

type Client = typeof db;
type PoolCtx = PoolTimes & { id: number };
type Member = { id: number; role: string };

const grantSelect = {
  id: true,
  poolId: true,
  pairingId: true,
  impersonatorId: true,
  status: true,
  endReason: true,
  requestedAt: true,
  acceptedAt: true,
  expiresAt: true,
  endedAt: true,
  impersonator: { select: { ...personSelect, role: true, status: true } },
  pairing: {
    select: {
      seniorId: true,
      activeJuniorId: true,
      senior: { select: { ...personSelect, avatarName: true, avatarKey: true } },
      junior: { select: personSelect },
      room: { select: { id: true } },
    },
  },
} as const;

const findGrant = (client: Db, grantId: number) =>
  client.impersonationGrant.findUnique({ where: { id: grantId }, select: grantSelect });
type GrantRow = NonNullable<Awaited<ReturnType<typeof findGrant>>>;

export function toGrantView(row: GrantRow, viewerId: number, pool: PoolTimes, now: Date): GrantView {
  const status = grantComputedStatus(row, pool, now);
  const isGranter = row.pairing.seniorId === viewerId;
  // เหตุผลที่จบ: ถ้ายังไม่ถูกบันทึกในฐานข้อมูล (หมดเวลา/เฉลย) ก็อนุมานจากสถานะที่คำนวณ
  const endReason =
    row.endReason ?? (status === "EXPIRED" ? "EXPIRED" : status === "ENDED_BY_REVEAL" ? "REVEAL" : null);
  return {
    id: row.id,
    poolId: row.poolId,
    pairingId: row.pairingId,
    myPart: isGranter ? "GRANTER" : "IMPERSONATOR",
    status,
    endReason,
    requestedAt: row.requestedAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    expiresAt: row.expiresAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    roomId: isGranter || status === "ACTIVE" ? (row.pairing.room?.id ?? null) : null,
    avatar: { avatarName: row.pairing.senior.avatarName, avatarKey: row.pairing.senior.avatarKey },
    senior: toPersonRef(row.pairing.senior),
    junior: toPersonRef(row.pairing.junior),
    impersonator: toPersonRef(row.impersonator),
  };
}

function assertRunning(pool: PoolTimes, now: Date) {
  if (poolPhase(pool, now) !== "RUNNING") {
    throw conflict("สวมรอยได้เฉพาะช่วงกิจกรรมกำลังดำเนินอยู่", "NOT_RUNNING");
  }
}

/** รายการของฉัน: ฝั่งพี่เจ้าของ และ/หรือ ฝั่งคนสวมรอย — พี่เท่านั้น */
export async function listGrants(
  client: Db,
  pool: PoolCtx,
  member: Member,
  as: "granter" | "impersonator" | undefined,
  now: Date,
): Promise<GrantView[]> {
  if (member.role !== "SENIOR") throw forbidden("เฉพาะพี่เทค", "SENIOR_ONLY");
  const granter = { pairing: { seniorId: member.id } };
  const impersonator = { impersonatorId: member.id };
  const rows = await client.impersonationGrant.findMany({
    where: {
      poolId: pool.id,
      ...(as === "granter" ? granter : as === "impersonator" ? impersonator : { OR: [granter, impersonator] }),
    },
    select: grantSelect,
    orderBy: { id: "desc" },
  });
  return rows.map((r) => toGrantView(r, member.id, pool, now));
}

/** พี่ขอสวมรอยในคู่ของพี่คนอื่น */
export async function requestGrant(
  client: Client,
  pool: PoolCtx,
  member: Member,
  pairingId: number,
  now: Date,
): Promise<GrantView> {
  if (member.role !== "SENIOR") throw forbidden("เฉพาะพี่เทคที่ขอสวมรอยได้", "SENIOR_ONLY");
  assertRunning(pool, now);

  const id = await client.$transaction(async (tx) => {
    const pairing = await tx.pairing.findFirst({
      where: { id: pairingId, poolId: pool.id, activeJuniorId: { not: null } },
      select: { seniorId: true, activeJuniorId: true },
    });
    if (!pairing) throw notFound("ไม่พบคู่นี้", "PAIRING_NOT_FOUND");
    if (pairing.seniorId === member.id) throw badRequest("สวมรอยคู่ของตัวเองไม่ได้", "OWN_PAIRING");

    // ล็อกแถวคู่ไว้จนจบ transaction → กดขอพร้อมกันสองครั้งจะเข้าคิว ไม่เกิดคำขอซ้ำ
    await tx.pairing.update({ where: { id: pairingId }, data: { activeJuniorId: pairing.activeJuniorId } });

    const open = await tx.impersonationGrant.findMany({
      where: { pairingId, impersonatorId: member.id, status: { in: ["PENDING", "ACTIVE"] } },
      select: { id: true, status: true, requestedAt: true, expiresAt: true },
    });
    for (const g of open) {
      if (isGrantActive(g, pool, now)) {
        throw conflict("คุณกำลังสวมรอยคู่นี้อยู่แล้ว", "GRANT_ALREADY_ACTIVE");
      }
      if (g.status === "PENDING" && !isPendingExpired(g, now)) {
        throw conflict("ส่งคำขอไปแล้ว รอพี่เจ้าของตอบ", "GRANT_ALREADY_PENDING");
      }
      await endRow(tx, g.id, "EXPIRED", now); // เก็บกวาดของเก่าที่หมดอายุแล้ว
    }
    const created = await tx.impersonationGrant.create({
      data: { poolId: pool.id, pairingId, impersonatorId: member.id, requestedAt: now },
      select: { id: true },
    });
    return created.id;
  });
  return view(client, id, member.id, pool, now);
}

/**
 * หาสิทธิ์สำหรับ route /api/grants/:grantId — คนที่ไม่เกี่ยวข้อง (รวมคนนอกบ้าน) = 404 เหมือนไม่มี
 */
export async function requireGrant(client: Db, grantId: number, userId: number) {
  const missing = () => notFound("ไม่พบคำขอสวมรอยนี้", "GRANT_NOT_FOUND");
  const grant = await findGrant(client, grantId);
  if (!grant) throw missing();
  const ctx = await requireMember(userId, grant.poolId).catch((err) => {
    throw err instanceof ApiError && err.status === 404 ? missing() : err;
  });
  const isGranter = grant.pairing.seniorId === ctx.member.id;
  if (!isGranter && grant.impersonatorId !== ctx.member.id) throw missing();
  return { grant, member: ctx.member, pool: ctx.pool, isGranter };
}
type GrantCtx = Awaited<ReturnType<typeof requireGrant>>;

function assertGranter(ctx: GrantCtx) {
  if (!ctx.isGranter) throw forbidden("เฉพาะพี่เจ้าของคู่ที่ตอบคำขอได้", "GRANTER_ONLY");
}

function assertPending(ctx: GrantCtx, now: Date) {
  if (grantComputedStatus(ctx.grant, ctx.pool, now) !== "PENDING") {
    throw conflict("คำขอนี้ตอบไม่ได้แล้ว", "GRANT_NOT_PENDING");
  }
}

/** อนุญาต → ใช้ได้ 24 ชม. · น้องหนึ่งคนมีคนสวมรอยได้ทีละคน (unique activePairingId) */
export async function acceptGrant(client: Client, ctx: GrantCtx, now: Date): Promise<GrantView> {
  assertGranter(ctx);
  assertPending(ctx, now);
  assertRunning(ctx.pool, now);
  const { grant } = ctx;
  if (grant.pairing.activeJuniorId === null) throw conflict("คู่นี้จบไปแล้ว", "PAIRING_ENDED");
  if (grant.impersonator.status !== "ACTIVE" || grant.impersonator.role !== "SENIOR") {
    throw conflict("คนขอไม่ได้เป็นพี่เทคในบ้านนี้แล้ว", "IMPERSONATOR_UNAVAILABLE");
  }
  const busy = () => conflict("น้องคนนี้มีคนสวมรอยอยู่แล้ว", "IMPERSONATOR_ALREADY_ACTIVE");

  try {
    await client.$transaction(async (tx) => {
      // เก็บกวาดแบบขี้เกียจ: สิทธิ์เก่าที่หมดเวลาแล้วแต่ยังถือ "ช่อง" ของคู่นี้อยู่
      await tx.impersonationGrant.updateMany({
        where: { activePairingId: grant.pairingId, expiresAt: { lte: now } },
        data: { status: "ENDED", endReason: "EXPIRED", endedAt: now, activePairingId: null },
      });
      const updated = await tx.impersonationGrant.updateMany({
        where: { id: grant.id, status: "PENDING" },
        data: {
          status: "ACTIVE",
          respondedAt: now,
          acceptedAt: now,
          expiresAt: grantExpiresAt(now),
          activePairingId: grant.pairingId,
        },
      });
      if (updated.count !== 1) throw conflict("คำขอนี้ตอบไม่ได้แล้ว", "GRANT_NOT_PENDING");
    });
  } catch (err) {
    if (isPrismaError(err, "P2002")) throw busy();
    throw err;
  }
  return view(client, grant.id, ctx.member.id, ctx.pool, now);
}

export async function declineGrant(client: Client, ctx: GrantCtx, now: Date): Promise<GrantView> {
  assertGranter(ctx);
  assertPending(ctx, now);
  const updated = await client.impersonationGrant.updateMany({
    where: { id: ctx.grant.id, status: "PENDING" },
    data: { status: "DECLINED", respondedAt: now },
  });
  if (updated.count !== 1) throw conflict("คำขอนี้ตอบไม่ได้แล้ว", "GRANT_NOT_PENDING");
  return view(client, ctx.grant.id, ctx.member.id, ctx.pool, now);
}

/** จบสิทธิ์/ยกเลิกคำขอ มีผลทันที: พี่เจ้าของ = REVOKED, คนสวมรอย = STOPPED */
export async function endGrant(client: Client, ctx: GrantCtx, now: Date): Promise<GrantView> {
  const status = grantComputedStatus(ctx.grant, ctx.pool, now);
  if (status !== "PENDING" && status !== "ACTIVE") throw conflict("สิทธิ์นี้จบไปแล้ว", "GRANT_ENDED");
  const count = await endRow(client, ctx.grant.id, ctx.isGranter ? "REVOKED" : "STOPPED", now);
  if (count !== 1) throw conflict("สิทธิ์นี้จบไปแล้ว", "GRANT_ENDED");
  return view(client, ctx.grant.id, ctx.member.id, ctx.pool, now);
}

async function endRow(client: Db, grantId: number, reason: "REVOKED" | "STOPPED" | "EXPIRED", now: Date) {
  const r = await client.impersonationGrant.updateMany({
    where: { id: grantId, status: { in: ["PENDING", "ACTIVE"] } },
    data: { status: "ENDED", endReason: reason, endedAt: now, activePairingId: null },
  });
  return r.count;
}

async function view(client: Db, grantId: number, viewerId: number, pool: PoolTimes, now: Date) {
  const row = await findGrant(client, grantId);
  if (!row) throw notFound("ไม่พบคำขอสวมรอยนี้", "GRANT_NOT_FOUND");
  return toGrantView(row, viewerId, pool, now);
}
