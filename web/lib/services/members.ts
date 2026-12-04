import type { Db } from "@/lib/db";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { MemberProfileResponse, MemberView, SetAvatarInput, UpdateMemberInput } from "@/lib/contracts/pools";
import { conflict, forbidden, isPrismaError, notFound } from "@/lib/http";
import { isRevealed, poolPhase, type PoolTimes } from "@/lib/rules/time";
import { getMemberScore } from "@/lib/services/karma";
import { memberRowSelect, toMemberView } from "@/lib/views/member-view";
import { toMyMemberView } from "@/lib/views/pool-view";

type Viewer = { id: number; role: string };

/** รายชื่อสมาชิก ACTIVE ของบ้าน — view ตามผู้ดู (อวตารซ่อนตามตาราง §3); ไม่บอกว่าใครคู่ใคร */
export async function listMembers(
  client: Db,
  pool: PoolTimes & { id: number },
  viewer: Viewer,
  now: Date,
  role?: MemberView["role"],
): Promise<MemberView[]> {
  const rows = await client.poolMember.findMany({
    where: { poolId: pool.id, status: "ACTIVE", ...(role ? { role } : {}) },
    select: memberRowSelect,
    orderBy: { id: "asc" },
  });
  const revealed = isRevealed(pool, now);
  return rows.map((r) => toMemberView(r, viewer, revealed));
}

/** พี่ตั้ง/แก้อวตารได้ทุกช่วง: ชื่อห้ามซ้ำในบ้าน และห้ามตรงชื่อจริง/ชื่อเล่นของสมาชิก */
export async function setAvatar(
  client: Db,
  pool: { id: number },
  member: { id: number; role: string },
  input: SetAvatarInput,
) {
  if (member.role !== "SENIOR") throw forbidden("เฉพาะพี่เทคที่ตั้งอวตารได้", "SENIOR_ONLY");

  await assertAvatarNameAllowed(client, pool.id, input.avatarName);

  try {
    const updated = await client.poolMember.update({
      where: { id: member.id },
      data: { avatarName: input.avatarName, avatarKey: input.avatarKey },
    });
    return toMyMemberView(updated);
  } catch (err) {
    if (isPrismaError(err, "P2002")) throw avatarNameTaken();
    throw err;
  }
}

export const avatarNameTaken = () => conflict("ชื่ออวตารนี้มีคนใช้แล้วในบ้านนี้", "AVATAR_NAME_TAKEN");

/**
 * ชื่ออวตารห้ามตรงชื่อจริง/ชื่อเล่นของสมาชิกในบ้าน (ไม่สนตัวพิมพ์) — ใช้ทั้งตอนตั้งทีหลังและตอนเข้าบ้าน
 * `joiner` = ชื่อจริง/ชื่อเล่นของคนที่กำลังจะเข้า (ยังไม่เป็นสมาชิก จึงไม่อยู่ในรายชื่อ) · ชื่อซ้ำกับอวตารคนอื่น กันที่ unique ของ DB
 */
export async function assertAvatarNameAllowed(
  client: Db,
  poolId: number,
  avatarName: string,
  joiner?: { realName: string; nickname: string },
) {
  const wanted = avatarName.trim().toLowerCase();
  const people = await client.poolMember.findMany({
    where: { poolId, status: "ACTIVE" },
    select: { user: { select: { realName: true, nickname: true } } },
  });
  const all = joiner ? [...people.map((p) => p.user), joiner] : people.map((p) => p.user);
  const clash = all.some(
    (u) => u.realName.trim().toLowerCase() === wanted || u.nickname.trim().toLowerCase() === wanted,
  );
  if (clash) {
    throw conflict("ชื่ออวตารห้ามตรงกับชื่อจริงหรือชื่อเล่นของสมาชิกในบ้าน", "AVATAR_NAME_REVEALS");
  }
}

/** น้องของพี่คนหนึ่ง (โปรไฟล์จริง) — พี่ด้วยกัน/ผู้ดูแลเห็นได้ก่อนเฉลย, ทุกคนหลังเฉลย (spec Q2) */
export async function listJuniorsOf(
  client: Db,
  pool: PoolTimes & { id: number },
  viewer: { id: number; role: string; isAdmin: boolean },
  seniorMemberId: number,
  now: Date,
) {
  const revealed = isRevealed(pool, now);
  if (!revealed && viewer.role !== "SENIOR" && !viewer.isAdmin) {
    throw forbidden("ยังไม่มีสิทธิ์ดูว่าพี่คนนี้ดูแลใคร", "NOT_ALLOWED");
  }
  const target = await client.poolMember.findFirst({
    where: { id: seniorMemberId, poolId: pool.id, status: "ACTIVE", role: "SENIOR" },
    select: { id: true },
  });
  if (!target) throw notFound("ไม่พบพี่เทคคนนี้", "SENIOR_NOT_FOUND");
  const pairings = await client.pairing.findMany({
    where: { poolId: pool.id, seniorId: seniorMemberId, activeJuniorId: { not: null } },
    select: { id: true, junior: { select: memberRowSelect } },
    orderBy: { id: "asc" },
  });
  return pairings.map((p) => ({
    pairingId: p.id,
    junior: toMemberView(p.junior, viewer, revealed),
  }));
}

/** โปรไฟล์สมาชิกคนหนึ่ง (โปรไฟล์จริง + ช่องทางติดต่อ) พร้อมคะแนนตามสิทธิ์ผู้ดู (spec 6.2) */
export async function getMemberProfile(
  client: Db,
  pool: PoolTimes & { id: number },
  viewer: Viewer,
  memberId: number,
  now: Date,
): Promise<MemberProfileResponse> {
  const row = await client.poolMember.findFirst({
    where: { id: memberId, poolId: pool.id, status: "ACTIVE" },
    select: {
      ...memberRowSelect,
      user: { select: { ...memberRowSelect.user.select, contact1: true, contact2: true } },
    },
  });
  if (!row) throw notFound("ไม่พบสมาชิกในบ้านนี้", "MEMBER_NOT_FOUND");
  const revealed = isRevealed(pool, now);
  const score = await getMemberScore(client, viewer, row, revealed);
  return {
    member: {
      ...toMemberView(row, viewer, revealed),
      contact1: row.user.contact1,
      contact2: row.user.contact2,
    },
    ...score,
  };
}

/**
 * ผู้ดูแลเพิ่ม/ถอดสิทธิ์ผู้ดูแลของสมาชิก (spec แก้เพิ่ม 2026-12-04 17:45) — บทบาทเปลี่ยนไม่ได้
 * ทำได้ทุกช่วงและแม้มีคู่อยู่ · น้องเป็นผู้ดูแลไม่ได้ (ผู้ดูแลเห็นตารางคู่ = เฉลยตัวเอง) · บ้านต้องเหลือผู้ดูแลเสมอ
 * ล็อกแถวบ้าน (FOR UPDATE) ก่อนตรวจ: ผู้ดูแลสองคนถอดตัวเองพร้อมกันจะถูกจัดคิว คนหลังเห็นผลของคนแรก
 */
export async function updateMember(
  client: PrismaClient,
  poolId: number,
  viewer: Viewer,
  memberId: number,
  input: UpdateMemberInput,
  now: Date,
): Promise<MemberView> {
  const { isAdmin } = input;
  const pool = await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Pool" WHERE "id" = ${poolId} FOR UPDATE`;
    const target = await tx.poolMember.findFirst({
      where: { id: memberId, poolId, status: "ACTIVE" },
      select: { role: true, isAdmin: true },
    });
    if (!target) throw notFound("ไม่พบสมาชิกในบ้านนี้", "MEMBER_NOT_FOUND");

    if (isAdmin !== target.isAdmin) {
      if (isAdmin && target.role === "JUNIOR") throw conflict("น้องเทคเป็นผู้ดูแลบ้านไม่ได้", "JUNIOR_ADMIN");
      if (!isAdmin) {
        const others = await tx.poolMember.count({
          where: { poolId, isAdmin: true, status: "ACTIVE", id: { not: memberId } },
        });
        if (others === 0) throw conflict("บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน", "LAST_ADMIN");
      }
      await tx.poolMember.update({ where: { id: memberId }, data: { isAdmin } });
    }
    return tx.pool.findUniqueOrThrow({ where: { id: poolId } });
  });

  const row = await client.poolMember.findUniqueOrThrow({ where: { id: memberId }, select: memberRowSelect });
  return toMemberView(row, viewer, isRevealed(pool, now));
}

/**
 * ออกจากบ้าน (spec P2, เจ้าของ #11) — status = LEFT ไม่ลบแถว: โพสต์ ข้อความ คะแนนยังอยู่
 * 🟡 กฎ: ผู้ดูแลคนสุดท้ายออกไม่ได้ (409 LAST_ADMIN) · หลังเริ่มกิจกรรม คนที่มีคู่ที่ยังใช้งานอยู่ออกไม่ได้ (409 PAIRED)
 *   ก่อนเริ่ม: คู่ของเขาถูกลบทิ้ง (ห้องคู่หายตาม) · พี่ที่ออก = ล้างอวตาร (ชื่อว่างให้คนอื่นใช้) · ผู้ดูแลที่ออก = ไม่เหลือสิทธิ์ผู้ดูแล
 *   สิทธิ์สวมรอยที่เขาเป็นคนสวมรอยจบ (STOPPED) · ภารกิจที่เขาเป็นเจ้าของ/คนทำและยังไม่จบถูกยกเลิก
 * ล็อกแถวบ้าน (FOR UPDATE) ก่อนตรวจ: ผู้ดูแลสองคนออกพร้อมกันจะถูกจัดคิว คนหลังเห็นผลของคนแรก
 */
export async function leaveHouse(client: PrismaClient, pool: PoolTimes & { id: number }, memberId: number, now: Date) {
  const phase = poolPhase(pool, now);
  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Pool" WHERE "id" = ${pool.id} FOR UPDATE`;
    const me = await tx.poolMember.findFirst({
      where: { id: memberId, poolId: pool.id, status: "ACTIVE" },
      select: { isAdmin: true },
    });
    if (!me) throw notFound("ไม่พบบ้านนี้", "POOL_NOT_FOUND");

    if (me.isAdmin) {
      const others = await tx.poolMember.count({
        where: { poolId: pool.id, isAdmin: true, status: "ACTIVE", id: { not: memberId } },
      });
      if (others === 0) throw conflict("บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน ตั้งคนอื่นเป็นผู้ดูแลก่อนออก", "LAST_ADMIN");
    }

    const mine = { OR: [{ seniorId: memberId }, { juniorId: memberId }], activeJuniorId: { not: null } };
    if (phase === "UPCOMING") {
      await tx.pairing.deleteMany({ where: { poolId: pool.id, ...mine } }); // cascade: ห้องคู่ คำใบ้
    } else if ((await tx.pairing.count({ where: { poolId: pool.id, ...mine } })) > 0) {
      throw conflict("มีคู่ที่กำลังดูแลกันอยู่ ออกจากบ้านไม่ได้ ให้ผู้ดูแลยกเลิกคู่ก่อน", "PAIRED");
    }

    await tx.impersonationGrant.updateMany({
      where: { poolId: pool.id, impersonatorId: memberId, status: { in: ["PENDING", "ACTIVE"] } },
      data: { status: "ENDED", endReason: "STOPPED", endedAt: now, activePairingId: null },
    });
    await tx.mission.updateMany({
      where: {
        status: { in: ["OPEN", "ACCEPTED", "SUBMITTED"] },
        OR: [{ doerId: memberId }, { post: { authorId: memberId, poolId: pool.id } }],
      },
      data: { status: "CANCELLED", cancelledAt: now, cancelledById: memberId },
    });
    await tx.poolMember.update({
      where: { id: memberId },
      data: { status: "LEFT", isAdmin: false, avatarName: null, avatarKey: null },
    });
  });
}
