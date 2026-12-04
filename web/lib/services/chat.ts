import { db } from "@/lib/db";
import type { MessageView, RoomListItem, RoomView, SendMessageInput } from "@/lib/contracts/rooms";
import { conflict, forbidden, notFound } from "@/lib/http";
import {
  getRoomAccess, roomSelect, seatFor, sendBlock, visibleMessagesWhere, type RoomAccess,
} from "@/lib/policies/room-access";
import { isRevealed } from "@/lib/rules/time";
import { award } from "@/lib/services/karma";
import { messageSelect, toMessageView, type MessageContext, type MessageRow } from "@/lib/views/message-view";
import { toPersonRef } from "@/lib/views/post-view";

export const LATEST_LIMIT = 30; // ไม่ใส่ after = เปิดห้อง
export const POLL_LIMIT = 100; // ใส่ after = ดึงต่อทีละไม่เกินนี้ (รอบถัดไปดึงที่เหลือ)

type Client = typeof db;

/** เข้าห้องไม่ได้ = 404 เสมอ (ไม่บอกว่าห้องมีอยู่) */
export async function requireRoom(client: Client, roomId: number, userId: number): Promise<RoomAccess> {
  const access = await getRoomAccess(client, roomId, userId);
  if (!access) throw notFound("ไม่พบห้องแชทนี้", "ROOM_NOT_FOUND");
  return access;
}

function messageContext(access: RoomAccess, now: Date): MessageContext {
  const { pairing, pool } = access.room;
  return {
    seat: access.seat,
    viewerId: access.meId,
    juniorId: pairing.juniorId,
    avatar: { avatarName: pairing.senior.avatarName, avatarKey: pairing.senior.avatarKey },
    revealed: isRevealed(pool, now),
  };
}

export function toRoomView(access: RoomAccess, now: Date): RoomView {
  const { room, seat } = access;
  const { avatar, revealed } = messageContext(access, now);
  const canSend = sendBlock(access, now) === null;
  const isJunior = seat === "JUNIOR";
  return {
    id: room.id,
    poolId: room.poolId,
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
  const ctx = messageContext(access, now);
  return rows.map((r) => toMessageView(r, ctx));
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
  if (input.isWhisper && access.seat === "IMPERSONATOR") {
    throw forbidden("คนสวมรอยส่งกระซิบไม่ได้", "WHISPER_NOT_ALLOWED");
  }

  const row = await client.$transaction(async (tx) => {
    const message = await tx.message.create({
      data: { roomId: access.room.id, senderId: access.meId, body: input.body, isWhisper: input.isWhisper },
      select: messageSelect,
    });
    if (!input.isWhisper) {
      await award(tx, {
        poolId: access.room.poolId,
        memberId: access.meId,
        type: "MESSAGE",
        sourceId: message.id,
        now,
      });
    }
    return message;
  });
  return toMessageView(row, messageContext(access, now));
}

/** ห้องทั้งหมดที่ฉันเข้าได้ในบ้านนี้: ห้องที่เปิดอยู่ก่อน แล้วเรียงตามข้อความล่าสุด */
export async function listRooms(
  client: Client,
  pool: { id: number },
  member: { id: number; role: string },
  now: Date,
): Promise<RoomListItem[]> {
  const rooms = await client.chatRoom.findMany({
    where: { poolId: pool.id, type: "PAIR", members: { some: { memberId: member.id } } },
    select: roomSelect,
  });
  const accesses = rooms.map((r) => seatFor(r, member)).filter((a): a is RoomAccess => a !== null);

  const items = await Promise.all(
    accesses.map(async (access): Promise<RoomListItem> => {
      const last = await client.message.findFirst({
        where: visibleMessagesWhere(access),
        select: messageSelect,
        orderBy: { id: "desc" },
      });
      return {
        ...toRoomView(access, now),
        lastMessage: last ? toMessageView(last, messageContext(access, now)) : null,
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
