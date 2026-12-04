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

/** พี่ตั้ง/แก้อวตาร: ก่อนเริ่มกิจกรรมเท่านั้น, ชื่อห้ามซ้ำในบ้าน และห้ามตรงชื่อจริง/ชื่อเล่นของสมาชิก */
export async function setAvatar(
  client: Db,
  pool: PoolTimes & { id: number },
  member: { id: number; role: string },
  input: SetAvatarInput,
  now: Date,
) {
  if (member.role !== "SENIOR") throw forbidden("เฉพาะพี่เทคที่ตั้งอวตารได้", "SENIOR_ONLY");
  if (poolPhase(pool, now) !== "UPCOMING") {
    throw conflict("กิจกรรมเริ่มแล้ว แก้อวตารไม่ได้", "AVATAR_LOCKED");
  }

  const wanted = input.avatarName.trim().toLowerCase();
  const people = await client.poolMember.findMany({
    where: { poolId: pool.id, status: "ACTIVE" },
    select: { user: { select: { realName: true, nickname: true } } },
  });
  const clash = people.some(
    (p) => p.user.realName.trim().toLowerCase() === wanted || p.user.nickname.trim().toLowerCase() === wanted,
  );
  if (clash) {
    throw conflict("ชื่ออวตารห้ามตรงกับชื่อจริงหรือชื่อเล่นของสมาชิกในบ้าน", "AVATAR_NAME_REVEALS");
  }

  try {
    const updated = await client.poolMember.update({
      where: { id: member.id },
      data: { avatarName: input.avatarName, avatarKey: input.avatarKey },
    });
    return toMyMemberView(updated);
  } catch (err) {
    if (isPrismaError(err, "P2002")) throw conflict("ชื่ออวตารนี้มีคนใช้แล้วในบ้านนี้", "AVATAR_NAME_TAKEN");
    throw err;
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
 * ผู้ดูแลเปลี่ยนบทบาท / สิทธิ์ผู้ดูแลของสมาชิก (spec 6.2) — ค่าเท่าเดิมไม่นับว่าแก้
 * กฎ: ก่อนเริ่มเท่านั้น · คนนั้นต้องไม่มีคู่ active · น้องเป็นผู้ดูแลไม่ได้ (ผู้ดูแลเห็นตารางคู่ = เฉลยตัวเอง)
 *     · บ้านต้องเหลือผู้ดูแลเสมอ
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
  const pool = await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Pool" WHERE "id" = ${poolId} FOR UPDATE`;
    const fresh = await tx.pool.findUniqueOrThrow({ where: { id: poolId } });
    const target = await tx.poolMember.findFirst({
      where: { id: memberId, poolId, status: "ACTIVE" },
      select: { role: true, isAdmin: true },
    });
    if (!target) throw notFound("ไม่พบสมาชิกในบ้านนี้", "MEMBER_NOT_FOUND");

    const role = input.role ?? target.role;
    const isAdmin = input.isAdmin ?? target.isAdmin;
    const roleChanged = role !== target.role;
    if (!roleChanged && isAdmin === target.isAdmin) return fresh;

    if (poolPhase(fresh, now) !== "UPCOMING") {
      throw conflict("กิจกรรมเริ่มแล้ว เปลี่ยนบทบาทหรือผู้ดูแลไม่ได้", "POOL_STARTED");
    }
    const paired = await tx.pairing.findFirst({
      where: { poolId, activeJuniorId: { not: null }, OR: [{ seniorId: memberId }, { juniorId: memberId }] },
      select: { id: true },
    });
    if (paired) throw conflict("คนนี้มีคู่อยู่ ยกเลิกคู่ก่อน", "HAS_ACTIVE_PAIR");
    if (isAdmin && role === "JUNIOR") throw conflict("น้องเทคเป็นผู้ดูแลบ้านไม่ได้", "JUNIOR_ADMIN");
    if (target.isAdmin && !isAdmin) {
      const others = await tx.poolMember.count({
        where: { poolId, isAdmin: true, status: "ACTIVE", id: { not: memberId } },
      });
      if (others === 0) throw conflict("บ้านต้องมีผู้ดูแลอย่างน้อย 1 คน", "LAST_ADMIN");
    }

    await tx.poolMember.update({
      where: { id: memberId },
      // พ้นจากพี่ = ทิ้งอวตาร (ชื่อว่างให้คนอื่นใช้ได้)
      data: { role, isAdmin, ...(roleChanged && role !== "SENIOR" ? { avatarName: null, avatarKey: null } : {}) },
    });
    // คำทายที่คนนี้ทายไว้ หรือที่ชี้มาที่คนนี้ ใช้ไม่ได้แล้วเมื่อบทบาทเปลี่ยน
    if (roleChanged) {
      await tx.guess.deleteMany({ where: { OR: [{ juniorId: memberId }, { guessedSeniorId: memberId }] } });
    }
    return fresh;
  });

  const row = await client.poolMember.findUniqueOrThrow({ where: { id: memberId }, select: memberRowSelect });
  // ถ้าแก้ตัวเอง บทบาทของผู้ดูคือบทบาทใหม่
  const me = viewer.id === memberId ? { id: viewer.id, role: row.role } : viewer;
  return toMemberView(row, me, isRevealed(pool, now));
}
