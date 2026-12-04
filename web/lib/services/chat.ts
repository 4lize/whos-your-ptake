import { db } from "@/lib/db";
import type { MessageView, RoomListItem, RoomView, SendMessageInput } from "@/lib/contracts/rooms";
import { conflict, forbidden, notFound } from "@/lib/http";
import {
  findLiveGrants, getRoomAccess, hadGrantOnRoom, roomSelect, seatFor, sendBlock, visibleMessagesWhere,
  type PairAccess, type RoomAccess,
} from "@/lib/policies/room-access";
import { isRevealed } from "@/lib/rules/time";
import { award } from "@/lib/services/karma";
import {
  messageSelect, toDirectMessageView, toMessageView, type MessageContext, type MessageRow,
} from "@/lib/views/message-view";
import { toPersonRef } from "@/lib/views/post-view";

export const LATEST_LIMIT = 30; // ไม่ใส่ after = เปิดห้อง
export const POLL_LIMIT = 100; // ใส่ after = ดึงต่อทีละไม่เกินนี้ (รอบถัดไปดึงที่เหลือ)

type Client = typeof db;

/** เข้าห้องไม่ได้ = 404 เสมอ (ไม่บอกว่าห้องมีอยู่) */
export async function requireRoom(client: Client, roomId: number, userId: number, now: Date): Promise<RoomAccess> {
  const access = await getRoomAccess(client, roomId, userId, now);
  if (!access) throw notFound("ไม่พบห้องแชทนี้", "ROOM_NOT_FOUND");
  return access;
}

const grantExpired = () => forbidden("สิทธิ์สวมรอยหมดแล้ว ขอใหม่ได้", "GRANT_EXPIRED");

/** เหมือน requireRoom แต่สำหรับ "ส่ง": คนที่สิทธิ์เพิ่งหมดได้ 403 GRANT_EXPIRED (spec 5.2) */
export async function requireRoomToSend(client: Client, roomId: number, userId: number, now: Date) {
  const access = await getRoomAccess(client, roomId, userId, now);
  if (access) return access;
  if (await hadGrantOnRoom(client, roomId, userId)) throw grantExpired();
  throw notFound("ไม่พบห้องแชทนี้", "ROOM_NOT_FOUND");
}

function messageContext(access: PairAccess, now: Date): MessageContext {
  const { pairing, pool } = access.room;
  return {
    seat: access.seat,
    viewerId: access.meId,
    juniorId: pairing.juniorId,
    avatar: { avatarName: pairing.senior.avatarName, avatarKey: pairing.senior.avatarKey },
    revealed: isRevealed(pool, now),
  };
}

/** แปลงข้อความหนึ่งแถวเป็น view ของผู้อ่านคนนี้ (ห้องคู่ = ตามกฎซ่อนผู้ส่ง, ห้องตัวจริง = ตัวจริงล้วน) */
export function messageViewFor(row: MessageRow, access: RoomAccess, now: Date): MessageView {
  return access.kind === "DIRECT" ? toDirectMessageView(row, access.meId) : toMessageView(row, messageContext(access, now));
}

export function toRoomView(access: RoomAccess, now: Date): RoomView {
  if (access.kind === "DIRECT") {
    return {
      id: access.room.id,
      poolId: access.room.poolId,
      type: "DIRECT",
      pairingId: null,
      mySeat: "SENIOR",
      counterpartRole: access.other.role === "JUNIOR" ? "JUNIOR" : "SENIOR",
      avatar: { avatarName: null, avatarKey: null },
      counterpart: { as: "MEMBER", ...toPersonRef(access.other) },
      closed: false,
      canSend: sendBlock(access, now) === null,
      canWhisper: false,
    };
  }
  const { room, seat } = access;
  const { avatar, revealed } = messageContext(access, now);
  const canSend = sendBlock(access, now) === null;
  const isJunior = seat === "JUNIOR";
  // น้องไม่มี key นี้เลย · พี่เจ้าของเห็นว่าใครกำลังสวม · คนสวมรอยเห็นเวลาหมดสิทธิ์ของตัวเอง
  const grant = access.grant && {
    id: access.grant.id,
    expiresAt: access.grant.expiresAt!.toISOString(),
    ...(seat === "SENIOR" ? { impersonator: toPersonRef(access.grant.impersonator) } : {}),
  };
  return {
    ...(grant ? { grant } : {}),
    id: room.id,
    poolId: room.poolId,
    type: "PAIR",
    pairingId: isJunior ? null : room.pairing.id,
    mySeat: seat,
    avatar,
    counterpart: isJunior
      ? { as: "AVATAR", ...avatar }
      : { as: "MEMBER", ...toPersonRef(room.pairing.junior) },
    ...(isJunior && revealed ? { revealedSenior: toPersonRef(room.pairing.senior) } : {}),
    closed: room.closedAt !== null,
    canSend,
    canWhisper: canSend && seat !== "IMPERSONATOR",
  };
}

/** ข้อความในห้อง เรียงเก่า → ใหม่ (กรองกระซิบ + ซ่อนผู้ส่งตามผู้อ่าน) */
export async function listMessages(
  client: Client,
  access: RoomAccess,
  after: number | undefined,
  now: Date,
): Promise<MessageView[]> {
  const where = visibleMessagesWhere(access);
  const rows: MessageRow[] =
    after === undefined
      ? (
          await client.message.findMany({ where, select: messageSelect, orderBy: { id: "desc" }, take: LATEST_LIMIT })
        ).reverse()
      : await client.message.findMany({
          where: { ...where, id: { gt: after } },
          select: messageSelect,
          orderBy: { id: "asc" },
          take: POLL_LIMIT,
        });
  return rows.map((r) => messageViewFor(r, access, now));
}

/** ส่งข้อความ + ให้แต้ม (กระซิบไม่ได้แต้ม) ใน transaction เดียว */
export async function sendMessage(
  client: Client,
  access: RoomAccess,
  input: Required<SendMessageInput>,
  now: Date,
): Promise<MessageView> {
  const block = sendBlock(access, now);
  if (block === "ROOM_CLOSED") throw conflict("ห้องนี้ปิดแล้ว (มีการเปลี่ยนคู่) อ่านได้อย่างเดียว", block);
  if (block === "CHAT_NOT_STARTED") throw conflict("ยังไม่ถึงเวลาเริ่มกิจกรรม", block);
  if (access.kind === "DIRECT" && input.isWhisper) {
    throw forbidden("ห้องตัวจริงไม่มีกระซิบ", "WHISPER_NOT_ALLOWED");
  }
  if (access.kind === "PAIR" && input.isWhisper && access.seat === "IMPERSONATOR") {
    throw forbidden("คนสวมรอยส่งกระซิบไม่ได้", "WHISPER_NOT_ALLOWED");
  }

  const grantId = access.kind === "PAIR" && access.seat === "IMPERSONATOR" ? access.grant!.id : null;

  const row = await client.$transaction(async (tx) => {
    if (grantId !== null) {
      // ล็อกแถวสิทธิ์ + เช็กซ้ำ: ถ้าพี่เจ้าของกดยกเลิกพร้อมกัน ข้อความจะไม่หลุดเข้าไปหลังยกเลิก
      const still = await tx.impersonationGrant.updateMany({
        where: { id: grantId, status: "ACTIVE", expiresAt: { gt: now } },
        data: { status: "ACTIVE" },
      });
      if (still.count !== 1) throw grantExpired();
    }
    const message = await tx.message.create({
      data: {
        roomId: access.room.id,
        senderId: access.meId, // ผู้ส่ง "จริง" เสมอ
        grantId,
        body: input.body,
        isWhisper: input.isWhisper,
      },
      select: messageSelect,
    });
    const event = { poolId: access.room.poolId, now };
    if (!input.isWhisper) {
      await award(tx, { ...event, memberId: access.meId, type: "MESSAGE", sourceId: message.id });
    }
    if (access.kind === "PAIR" && grantId !== null) {
      // ข้อความแรกของสิทธิ์นี้ → คนสวมรอยและพี่ที่อนุญาตได้แต้ม (ครั้งเดียวต่อสิทธิ์)
      const first = await tx.impersonationGrant.updateMany({
        where: { id: grantId, firstUsedAt: null },
        data: { firstUsedAt: now },
      });
      if (first.count === 1) {
        await award(tx, { ...event, memberId: access.meId, type: "IMPERSONATOR", sourceId: grantId });
        await award(tx, { ...event, memberId: access.room.pairing.seniorId, type: "GRANTER", sourceId: grantId });
      }
    }
    return message;
  });
  return messageViewFor(row, access, now);
}

/** ห้องทั้งหมดที่ฉันเข้าได้ในบ้านนี้: ห้องที่เปิดอยู่ก่อน แล้วเรียงตามข้อความล่าสุด */
export async function listRooms(
  client: Client,
  pool: { id: number },
  member: { id: number; role: string },
  now: Date,
): Promise<RoomListItem[]> {
  const impersonating = await client.impersonationGrant.findMany({
    where: { poolId: pool.id, impersonatorId: member.id, status: "ACTIVE", expiresAt: { gt: now } },
    select: { pairingId: true },
  });
  const rooms = await client.chatRoom.findMany({
    where: {
      poolId: pool.id,
      OR: [
        { members: { some: { memberId: member.id } } }, // ห้องคู่ของฉัน + ห้องตัวจริงของฉัน
        { type: "PAIR", pairingId: { in: impersonating.map((g) => g.pairingId) } },
      ],
    },
    select: roomSelect,
  });
  const pairingIds = rooms.map((r) => r.pairing?.id).filter((id): id is number => typeof id === "number");
  const grants = await findLiveGrants(client, { pairingId: { in: pairingIds } }, now);
  const accesses = rooms
    .map((r) => seatFor(r, member, grants, now))
    .filter((a): a is RoomAccess => a !== null);

  const items = await Promise.all(
    accesses.map(async (access): Promise<RoomListItem> => {
      const last = await client.message.findFirst({
        where: visibleMessagesWhere(access),
        select: messageSelect,
        orderBy: { id: "desc" },
      });
      return {
        ...toRoomView(access, now),
        lastMessage: last ? messageViewFor(last, access, now) : null,
      };
    }),
  );
  return items.sort(
    (a, b) =>
      Number(a.closed) - Number(b.closed) ||
      (b.lastMessage?.id ?? 0) - (a.lastMessage?.id ?? 0) ||
      a.id - b.id,
  );
}
