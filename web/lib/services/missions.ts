import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { ConfirmMissionResponse, ListMissionsQuery, MissionView } from "@/lib/contracts/missions";
import { conflict, forbidden, notFound } from "@/lib/http";
import { canSeeMissions } from "@/lib/policies/visibility";
import { missionPairAlreadyCounted } from "@/lib/rules/karma";
import {
  canIssue,
  nextMissionStatus,
  type MissionActor,
  type MissionCommand,
  type MissionStatus,
} from "@/lib/rules/mission";
import { bangkokDayRange, poolPhase, type PoolTimes } from "@/lib/rules/time";
import { missionSelect, toMissionView } from "@/lib/views/mission-view";
import { award, type AwardResult } from "./karma";
import { ensureDirectRoom } from "./direct";

type Pool = PoolTimes & { id: number };
type Member = { id: number; role: string; status: string };

const NOT_FOUND = () => notFound("ไม่พบภารกิจนี้", "MISSION_NOT_FOUND");

/** ภารกิจ + ผู้ใช้เป็นสมาชิกบ้านของมัน + ต้องเป็นพี่ — ไม่ใช่ = 404 เหมือนไม่มีภารกิจนี้อยู่จริง (spec 5.6) */
async function loadContext(client: PrismaClient, userId: number, missionId: number) {
  const mission = await client.mission.findUnique({
    where: { id: missionId },
    select: { ...missionSelect, post: { select: { ...missionSelect.post.select, poolId: true } } },
  });
  if (!mission) throw NOT_FOUND();
  const poolId = mission.post.poolId;
  const found = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId, userId } },
    include: { pool: true },
  });
  if (!found || found.status !== "ACTIVE" || !canSeeMissions(found)) throw NOT_FOUND();
  const { pool, ...member } = found;
  return { mission, member, pool };
}

async function viewOf(client: PrismaClient, missionId: number, viewerMemberId: number): Promise<MissionView> {
  const row = await client.mission.findUniqueOrThrow({ where: { id: missionId }, select: missionSelect });
  return toMissionView(row, viewerMemberId);
}

/** ตลาดภารกิจ: open = ภารกิจที่ยังเปิดของคนอื่น · asked = ที่ฉันขอ · taken = ที่ฉันเป็นคนทำ */
export async function listMissions(
  client: PrismaClient,
  pool: Pool,
  member: Member,
  query: ListMissionsQuery,
): Promise<MissionView[]> {
  if (!canSeeMissions(member)) throw NOT_FOUND();
  const where =
    query.view === "open"
      ? { status: "OPEN" as const, post: { poolId: pool.id, authorId: { not: member.id } } }
      : query.view === "asked"
        ? { post: { poolId: pool.id, authorId: member.id } }
        : { doerId: member.id, post: { poolId: pool.id } };
  const rows = await client.mission.findMany({
    where,
    select: missionSelect,
    orderBy: { id: "desc" },
    take: 100,
  });
  return rows.map((r) => toMissionView(r, member.id));
}

/**
 * ด่านร่วมของทุกคำสั่ง: พี่ในบ้านนี้ → บ้านกำลังดำเนินอยู่ → คนกดมีสิทธิ์ → สถานะปัจจุบันทำคำสั่งนี้ได้
 * ตารางอยู่ที่ rules/mission.ts (ฟังก์ชันล้วน) ที่นี่เหลือแค่แตะฐานข้อมูล
 */
async function guard(client: PrismaClient, userId: number, missionId: number, command: MissionCommand, now: Date) {
  const ctx = await loadContext(client, userId, missionId);
  if (poolPhase(ctx.pool, now) !== "RUNNING") {
    throw conflict("ทำภารกิจได้เฉพาะช่วงที่กิจกรรมกำลังดำเนินอยู่", "POOL_NOT_RUNNING");
  }
  const actor: MissionActor =
    ctx.mission.post.authorId === ctx.member.id ? "OWNER" : ctx.mission.doerId === ctx.member.id ? "DOER" : "OTHER";
  if (!canIssue(command, actor)) {
    throw forbidden(DENIED[command], "MISSION_FORBIDDEN");
  }
  const next = nextMissionStatus(ctx.mission.status as MissionStatus, command);
  if (!next) throw conflict("ภารกิจนี้อยู่ในสถานะที่ทำคำสั่งนี้ไม่ได้แล้ว", "MISSION_BAD_STATE");
  return { ...ctx, next };
}

const DENIED: Record<MissionCommand, string> = {
  interest: "เจ้าของภารกิจกดรับภารกิจของตัวเองไม่ได้",
  accept: "เจ้าของภารกิจเท่านั้นที่เลือกคนทำได้",
  submit: "เฉพาะคนที่ถูกเลือกให้ทำเท่านั้นที่กดทำเสร็จได้",
  confirm: "เจ้าของภารกิจเท่านั้นที่ยืนยันได้",
  cancel: "เฉพาะเจ้าของหรือคนทำที่ยกเลิกได้",
};

// เปลี่ยนสถานะด้วย updateMany(where: id + สถานะที่คาด) แล้วเช็กว่าแก้ได้ 1 แถว — กันกดซ้อน/กดพร้อมกัน (409)
const LOST_RACE = () => conflict("มีคนเปลี่ยนสถานะภารกิจนี้ไปก่อนแล้ว", "MISSION_BAD_STATE");

/** ข้อความที่ตามหลังการ์ดภารกิจ Tag "ปลอมตัว" (คำขอจริงยังไปทางเมนูสวมรอย) */
export const IMPERSONATE_REQUEST_TEXT = "ขอปลอมตัวคุยกับน้องให้นะ";

/**
 * "รับภารกิจนี้" — กดซ้ำได้ ไม่เกิดอะไรขึ้นเพิ่ม (idempotent)
 * กดครั้งแรก: ส่งการ์ดภารกิจเข้าห้องตัวจริงพี่↔พี่ (เปิดห้องถ้ายังไม่มี) พร้อมบันทึกความสนใจ ใน transaction เดียว
 *   Tag ปลอมตัว: ตามด้วยข้อความขอปลอมตัวอีก 1 ข้อความ · การ์ด/ข้อความอัตโนมัติไม่ได้แต้มแชท
 *   เจ้าของออกจากบ้านไปแล้ว: บันทึกความสนใจเฉยๆ ไม่ส่งการ์ด
 */
export async function expressInterest(client: PrismaClient, userId: number, missionId: number, now: Date) {
  const { member, mission } = await guard(client, userId, missionId, "interest", now);
  const ownerId = mission.post.authorId;
  const owner = await client.poolMember.findUnique({ where: { id: ownerId }, select: { status: true } });
  const roomId =
    owner?.status === "ACTIVE" ? await ensureDirectRoom(client, mission.post.poolId, member.id, ownerId) : null;

  await client.$transaction(async (tx) => {
    const created = await tx.missionInterest.createMany({
      data: [{ missionId, memberId: member.id }],
      skipDuplicates: true,
    });
    if (created.count !== 1 || roomId === null) return;
    await tx.message.create({
      data: { roomId, senderId: member.id, kind: "MISSION_CARD", missionId, body: `สนใจทำภารกิจ: ${mission.title}` },
    });
    if (mission.tag === "IMPERSONATE") {
      await tx.message.create({ data: { roomId, senderId: member.id, body: IMPERSONATE_REQUEST_TEXT } });
    }
  });
  return { mission: await viewOf(client, missionId, member.id) };
}

/** เจ้าของเลือกคนทำ (ต้องเคยกดสนใจ) */
export async function acceptMission(
  client: PrismaClient,
  userId: number,
  missionId: number,
  doerId: number,
  now: Date,
) {
  const { member } = await guard(client, userId, missionId, "accept", now);
  const interested = await client.missionInterest.findUnique({
    where: { missionId_memberId: { missionId, memberId: doerId } },
    select: { memberId: true },
  });
  if (!interested) throw conflict("คนนี้ยังไม่ได้กดรับภารกิจนี้", "DOER_NOT_INTERESTED");
  const r = await client.mission.updateMany({
    where: { id: missionId, status: "OPEN" },
    data: { status: "ACCEPTED", doerId, acceptedAt: now },
  });
  if (r.count !== 1) throw LOST_RACE();
  return { mission: await viewOf(client, missionId, member.id) };
}

/** คนทำกด "ทำเสร็จแล้ว (รอยืนยัน)" */
export async function submitMission(client: PrismaClient, userId: number, missionId: number, now: Date) {
  const { member } = await guard(client, userId, missionId, "submit", now);
  const r = await client.mission.updateMany({
    where: { id: missionId, status: "ACCEPTED", doerId: member.id },
    data: { status: "SUBMITTED", submittedAt: now },
  });
  if (r.count !== 1) throw LOST_RACE();
  return { mission: await viewOf(client, missionId, member.id) };
}

/** ยกเลิก (เจ้าของหรือคนทำ) — มีผลทันที ทำใหม่ต้องลงโพสต์ใหม่ */
export async function cancelMission(client: PrismaClient, userId: number, missionId: number, now: Date) {
  const { member, mission } = await guard(client, userId, missionId, "cancel", now);
  const r = await client.mission.updateMany({
    where: { id: missionId, status: mission.status }, // สถานะต้องยังเป็นอย่างที่เพิ่งอ่านมา
    data: { status: "CANCELLED", cancelledAt: now, cancelledById: member.id },
  });
  if (r.count !== 1) throw LOST_RACE();
  return { mission: await viewOf(client, missionId, member.id) };
}

/**
 * เจ้าของยืนยันว่าเสร็จจริง → CONFIRMED + แต้มทั้งสองฝ่าย ใน transaction เดียว
 * กันปั่นแต้ม: คู่ (เจ้าของ, คนทำ) เดิมได้แต้มภารกิจได้วันละ 1 ภารกิจ (วันตามเวลาไทย)
 */
export async function confirmMission(
  client: PrismaClient,
  userId: number,
  missionId: number,
  now: Date,
): Promise<ConfirmMissionResponse> {
  const { member, mission, pool } = await guard(client, userId, missionId, "confirm", now);
  const doerId = mission.doerId;
  if (doerId === null) throw conflict("ภารกิจนี้ยังไม่มีคนทำ", "MISSION_BAD_STATE");

  const karma = await client.$transaction(async (tx) => {
    const r = await tx.mission.updateMany({
      where: { id: missionId, status: "SUBMITTED" },
      data: { status: "CONFIRMED", confirmedAt: now },
    });
    if (r.count !== 1) throw LOST_RACE();

    const { start, end } = bangkokDayRange(now);
    const doneToday = await tx.mission.findMany({
      where: { id: { not: missionId }, status: "CONFIRMED", confirmedAt: { gte: start, lt: end }, post: { poolId: pool.id } },
      select: { doerId: true, post: { select: { authorId: true } } },
    });
    const pairs = doneToday.map((m) => ({ giverId: m.post.authorId, doerId: m.doerId ?? -1 }));
    if (missionPairAlreadyCounted(pairs, { giverId: member.id, doerId })) {
      const limited: AwardResult = { awarded: false, points: 0, reason: "PAIR_LIMIT" };
      return { giver: limited, doer: limited };
    }
    return {
      giver: await award(tx, { poolId: pool.id, memberId: member.id, type: "MISSION_GIVER", sourceId: missionId, now }),
      doer: await award(tx, { poolId: pool.id, memberId: doerId, type: "MISSION_DOER", sourceId: missionId, now }),
    };
  });
  return { mission: await viewOf(client, missionId, member.id), karma };
}
