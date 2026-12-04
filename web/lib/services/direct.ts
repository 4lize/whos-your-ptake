import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { RoomView } from "@/lib/contracts/rooms";
import { forbidden, isPrismaError, notFound } from "@/lib/http";
import { roomSelect, seatFor } from "@/lib/policies/room-access";
import { toRoomView } from "@/lib/services/chat";

export const dmKeyOf = (poolId: number, a: number, b: number) => `${poolId}:${Math.min(a, b)}:${Math.max(a, b)}`;

type Me = { id: number; role: string };

/**
 * เปิด (หรือหาห้องเดิม) ห้องตัวจริง 2 คน — พี่↔พี่, น้อง↔น้อง, น้อง→พี่
 * 🟡 กฎ: ผู้ชมไม่ได้ · คุยกับตัวเองไม่ได้ · อีกฝ่ายต้องเป็นสมาชิก ACTIVE ที่ไม่ใช่ผู้ชม
 *   พี่เป็นฝ่ายเริ่มทักน้องเองไม่ได้ (ห้องตัวจริงของพี่กับน้องจะเฉลยว่าใครเป็นพี่เทค) — แต่ถ้าน้องเปิดไว้แล้วก็คุยในห้องนั้นได้
 * dmKey กันห้องซ้ำ: เปิดพร้อมกันสองฝ่าย → ตัวที่แพ้ unique (P2002) ไปหาห้องของตัวที่ชนะ
 */
export async function openDirectRoom(
  client: PrismaClient,
  poolId: number,
  me: Me,
  targetMemberId: number,
  now: Date,
): Promise<{ room: RoomView; created: boolean }> {
  const NOT_FOUND = () => notFound("ไม่พบสมาชิกคนนี้ในบ้าน", "MEMBER_NOT_FOUND");
  if (me.role === "OBSERVER") throw forbidden("ผู้ชมแชทกับสมาชิกไม่ได้", "DM_NOT_ALLOWED");
  if (targetMemberId === me.id) throw forbidden("คุยกับตัวเองไม่ได้", "DM_NOT_ALLOWED");

  const target = await client.poolMember.findFirst({
    where: { id: targetMemberId, poolId, status: "ACTIVE" },
    select: { id: true, role: true },
  });
  if (!target) throw NOT_FOUND();
  if (target.role === "OBSERVER") throw forbidden("ผู้ชมไม่มีห้องแชท", "DM_NOT_ALLOWED");

  const dmKey = dmKeyOf(poolId, me.id, target.id);
  const existing = async (created: boolean) => {
    const found = await client.chatRoom.findUnique({ where: { dmKey }, select: roomSelect });
    if (!found) return null;
    const access = seatFor(found, me, [], now);
    if (!access) throw NOT_FOUND();
    return { room: toRoomView(access, now), created };
  };

  const already = await existing(false);
  if (already) return already;
  if (me.role === "SENIOR" && target.role === "JUNIOR") {
    throw forbidden("พี่เริ่มทักน้องเองไม่ได้ ต้องรอน้องทักก่อน", "DM_NOT_ALLOWED");
  }
  try {
    await client.chatRoom.create({
      data: {
        poolId,
        type: "DIRECT",
        dmKey,
        members: { create: [{ memberId: me.id }, { memberId: target.id }] },
      },
    });
    return (await existing(true))!;
  } catch (err) {
    if (isPrismaError(err, "P2002")) return (await existing(false))!; // อีกฝ่ายเปิดพร้อมกัน
    throw err;
  }
}

/**
 * หาห้องตัวจริงของ 2 คนนี้ ไม่มีก็สร้าง → คืน roomId · ไม่ตรวจสิทธิ์ (ผู้เรียกตรวจแล้ว เช่นพี่↔พี่จากการ์ดภารกิจ)
 * เปิดพร้อมกัน: ตัวที่แพ้ unique (dmKey) ไปหาห้องของตัวที่ชนะ
 */
export async function ensureDirectRoom(client: PrismaClient, poolId: number, aId: number, bId: number): Promise<number> {
  const dmKey = dmKeyOf(poolId, aId, bId);
  const find = () => client.chatRoom.findUnique({ where: { dmKey }, select: { id: true } });
  const found = await find();
  if (found) return found.id;
  try {
    const room = await client.chatRoom.create({
      data: { poolId, type: "DIRECT", dmKey, members: { create: [{ memberId: aId }, { memberId: bId }] } },
      select: { id: true },
    });
    return room.id;
  } catch (err) {
    if (isPrismaError(err, "P2002")) return (await find())!.id;
    throw err;
  }
}
