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
  // DIRECT: อีกฝ่ายของห้อง (ตัวจริงล้วน) · PAIR: ใช้แค่เช็กว่าเป็นสมาชิกห้องไหม
  members: { select: { memberId: true, member: { select: { ...personSelect, role: true, status: true } } } },
} as const;

export function findRoom(client: Db, roomId: number) {
  return client.chatRoom.findUnique({ where: { id: roomId }, select: roomSelect });
}

export type FoundRoom = NonNullable<Awaited<ReturnType<typeof findRoom>>>;
export type RoomRow = FoundRoom & { pairing: NonNullable<FoundRoom["pairing"]> };
export type PersonWithRole = FoundRoom["members"][number]["member"];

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

// ห้องคู่ (PAIR): อวตารพี่ ↔ น้อง + คนสวมรอย · ห้องตัวจริง (DIRECT): 2 คน คุยในนามตัวจริงทั้งคู่ ไม่มีกระซิบ ไม่มีสวมรอย
export type PairAccess = {
  kind: "PAIR";
  room: RoomRow;
  meId: number; // PoolMember.id ของฉันในบ้านของห้องนี้
  seat: Seat;
  grant: LiveGrant | null;
};
export type DirectAccess = {
  kind: "DIRECT";
  room: FoundRoom;
  meId: number;
  other: PersonWithRole; // อีกฝ่ายของห้อง
};
export type RoomAccess = PairAccess | DirectAccess;

/**
 * ที่นั่งของสมาชิกคนนี้ในห้องนี้ (null = เข้าไม่ได้) — ผู้เรียกต้องเช็กมาก่อนว่าเป็นสมาชิก ACTIVE
 * ห้องคู่: สมาชิกห้อง → SENIOR/JUNIOR · ไม่ใช่สมาชิกแต่มีสิทธิ์สวมรอยที่ยังใช้ได้ "ตอนนี้" → IMPERSONATOR
 * ห้องตัวจริง: เฉพาะ 2 คนในห้อง (ผู้ชมเข้าไม่ได้) และอีกฝ่ายต้องยังอยู่ในบ้าน
 * `grants` = สิทธิ์ ACTIVE ของคู่นี้ (ตรวจเวลา + วันเฉลยซ้ำที่นี่ด้วย now ทุกครั้ง)
 */
export function seatFor(
  room: FoundRoom,
  member: { id: number; role: string },
  grants: LiveGrant[],
  now: Date,
): RoomAccess | null {
  if (member.role === "OBSERVER") return null;
  if (room.type === "DIRECT") {
    if (!room.members.some((m) => m.memberId === member.id)) return null;
    const other = room.members.find((m) => m.memberId !== member.id)?.member;
    if (!other || other.status !== "ACTIVE") return null;
    return { kind: "DIRECT", room, meId: member.id, other };
  }
  const { pairing } = room;
  if (!pairing) return null;
  const live = grants.filter((g) => g.pairingId === pairing.id && isGrantActive(g, room.pool, now));
  const base = { kind: "PAIR" as const, room: { ...room, pairing }, meId: member.id };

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
  const grants =
    room.type === "PAIR" && room.pairing
      ? await findLiveGrants(client, { pairingId: { in: [room.pairing.id] } }, now)
      : [];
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
    ...(access.kind === "PAIR" && access.seat === "IMPERSONATOR" ? { isWhisper: false } : {}),
  };
}

/** ทำไมส่งไม่ได้ (null = ส่งได้) */
export function sendBlock(access: RoomAccess, now: Date): "CHAT_NOT_STARTED" | "ROOM_CLOSED" | null {
  if (access.room.closedAt) return "ROOM_CLOSED";
  if (poolPhase(access.room.pool, now) === "UPCOMING") return "CHAT_NOT_STARTED";
  return null;
}
