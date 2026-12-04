import type { Db } from "@/lib/db";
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

export type RoomAccess = {
  room: RoomRow;
  meId: number; // PoolMember.id ของฉันในบ้านของห้องนี้
  seat: Seat;
};

/** ที่นั่งของสมาชิกคนนี้ในห้องนี้ (null = เข้าไม่ได้) — ผู้เรียกต้องเช็กมาก่อนว่าเป็นสมาชิก ACTIVE */
export function seatFor(room: FoundRoom, member: { id: number; role: string }): RoomAccess | null {
  const { pairing } = room;
  if (room.type !== "PAIR" || !pairing || member.role === "OBSERVER") return null; // DIRECT = P1
  if (!room.members.some((m) => m.memberId === member.id)) return null;
  const seat: Seat = member.id === pairing.juniorId ? "JUNIOR" : "SENIOR";
  return { room: { ...room, pairing }, meId: member.id, seat };
}

/** หาห้อง + ที่นั่งของผู้ใช้คนนี้ — null = ไม่มีห้อง/ไม่มีสิทธิ์ (route ตอบ 404 เหมือนกันทั้งคู่) */
export async function getRoomAccess(client: Db, roomId: number, userId: number): Promise<RoomAccess | null> {
  const room = await findRoom(client, roomId);
  if (!room) return null;
  const me = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId: room.poolId, userId } },
    select: { id: true, role: true, status: true },
  });
  if (!me || me.status !== "ACTIVE") return null;
  return seatFor(room, me);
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
