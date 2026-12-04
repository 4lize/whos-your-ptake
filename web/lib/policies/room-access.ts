import type { Db } from "@/lib/db";
import { isGrantActive } from "@/lib/rules/impersonation";
import { poolPhase } from "@/lib/rules/time";
import type { Seat } from "@/lib/views/message-view";
import { personSelect } from "@/lib/views/post-view";

// ใครเข้าห้องไหนได้ (spec 5.1, 5.2) — ทุก route ใต้ /api/rooms ถามที่นี่ที่เดียว

export const roomSelect = {
  id: true,
  poolId: true,
  type: true,
  closedAt: true,
  pool: { select: { startAt: true, endAt: true, revealedAt: true } },
  pairing: {
    select: {
      id: true,
      seniorId: true,
      juniorId: true,
      senior: { select: { ...personSelect, avatarName: true, avatarKey: true } },
      junior: { select: personSelect },
    },
  },
  members: { select: { memberId: true } },
} as const;

export function findRoom(client: Db, roomId: number) {
  return client.chatRoom.findUnique({ where: { id: roomId }, select: roomSelect });
}

type FoundRoom = NonNullable<Awaited<ReturnType<typeof findRoom>>>;
export type RoomRow = FoundRoom & { pairing: NonNullable<FoundRoom["pairing"]> };

// สิทธิ์สวมรอยที่กำลังใช้อยู่บนห้องนี้ (คนสวมรอย = ของตัวเอง, พี่เจ้าของ = ของคนที่กำลังสวม, น้อง = ไม่มีเสมอ)
export const liveGrantSelect = {
  id: true,
  pairingId: true,
  impersonatorId: true,
  status: true,
  expiresAt: true,
  impersonator: { select: personSelect },
} as const;

export function findLiveGrants(client: Db, where: { pairingId: { in: number[] } }, now: Date) {
  return client.impersonationGrant.findMany({
    where: { ...where, status: "ACTIVE", expiresAt: { gt: now } },
    select: liveGrantSelect,
  });
}
export type LiveGrant = Awaited<ReturnType<typeof findLiveGrants>>[number];

export type RoomAccess = {
  room: RoomRow;
  meId: number; // PoolMember.id ของฉันในบ้านของห้องนี้
  seat: Seat;
  grant: LiveGrant | null;
};

/**
 * ที่นั่งของสมาชิกคนนี้ในห้องนี้ (null = เข้าไม่ได้) — ผู้เรียกต้องเช็กมาก่อนว่าเป็นสมาชิก ACTIVE
 * สมาชิกห้อง → SENIOR/JUNIOR · ไม่ใช่สมาชิกแต่มีสิทธิ์สวมรอยที่ยังใช้ได้ "ตอนนี้" → IMPERSONATOR
 * `grants` = สิทธิ์ ACTIVE ของคู่นี้ (ตรวจเวลา + วันเฉลยซ้ำที่นี่ด้วย now ทุกครั้ง)
 */
export function seatFor(
  room: FoundRoom,
  member: { id: number; role: string },
  grants: LiveGrant[],
  now: Date,
): RoomAccess | null {
  const { pairing } = room;
  if (room.type !== "PAIR" || !pairing || member.role === "OBSERVER") return null; // DIRECT = P1
  const live = grants.filter((g) => g.pairingId === pairing.id && isGrantActive(g, room.pool, now));
  const base = { room: { ...room, pairing }, meId: member.id };

  if (room.members.some((m) => m.memberId === member.id)) {
    if (member.id === pairing.juniorId) return { ...base, seat: "JUNIOR", grant: null };
    return { ...base, seat: "SENIOR", grant: live[0] ?? null };
  }
  const mine = live.find((g) => g.impersonatorId === member.id);
  if (!mine || member.role !== "SENIOR" || room.closedAt) return null;
  return { ...base, seat: "IMPERSONATOR", grant: mine };
}

/** หาห้อง + ที่นั่งของผู้ใช้คนนี้ — null = ไม่มีห้อง/ไม่มีสิทธิ์ (route ตอบ 404 เหมือนกันทั้งคู่) */
export async function getRoomAccess(
  client: Db,
  roomId: number,
  userId: number,
  now: Date,
): Promise<RoomAccess | null> {
  const room = await findRoom(client, roomId);
  if (!room) return null;
  const me = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId: room.poolId, userId } },
    select: { id: true, role: true, status: true },
  });
  if (!me || me.status !== "ACTIVE") return null;
  const grants = room.pairing ? await findLiveGrants(client, { pairingId: { in: [room.pairing.id] } }, now) : [];
  return seatFor(room, me, grants, now);
}

/** เคยได้รับอนุญาตให้สวมรอยห้องนี้ไหม — ใช้ตอบ "สิทธิ์หมดแล้ว" แทน "ไม่พบห้อง" ให้คนที่รู้จักห้องอยู่แล้ว */
export async function hadGrantOnRoom(client: Db, roomId: number, userId: number): Promise<boolean> {
  const count = await client.impersonationGrant.count({
    where: {
      acceptedAt: { not: null },
      pairing: { room: { id: roomId } },
      impersonator: { userId, status: "ACTIVE" },
    },
  });
  return count > 0;
}

/** ใช้กับทุก query ที่อ่านข้อความ: คนสวมรอยไม่เคยได้ข้อความกระซิบ (กรองที่ฐานข้อมูล) */
export function visibleMessagesWhere(access: RoomAccess) {
  return {
    roomId: access.room.id,
    ...(access.seat === "IMPERSONATOR" ? { isWhisper: false } : {}),
  };
}

/** ทำไมส่งไม่ได้ (null = ส่งได้) */
export function sendBlock(access: RoomAccess, now: Date): "CHAT_NOT_STARTED" | "ROOM_CLOSED" | null {
  if (access.room.closedAt) return "ROOM_CLOSED";
  if (poolPhase(access.room.pool, now) === "UPCOMING") return "CHAT_NOT_STARTED";
  return null;
}
