import { db } from "@/lib/db";
import { PATCH as setAvatarRoute } from "@/app/api/pools/[poolId]/members/me/route";
import { POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { GET as roomsRoute } from "@/app/api/pools/[poolId]/rooms/route";
import { GET as roomRoute } from "@/app/api/rooms/[roomId]/route";
import { GET as listRoute, POST as sendRoute } from "@/app/api/rooms/[roomId]/messages/route";
import type { TestClient } from "./db";
import { makeWorld, startPool } from "./world";

export type World = Awaited<ReturnType<typeof makeWorld>>;
type Who = { client: TestClient; memberId: number };

export const getRoom = (who: Who, roomId: number) =>
  who.client.call(roomRoute, { params: { roomId: String(roomId) } });

export const listRooms = (who: Who, poolId: number) =>
  who.client.call(roomsRoute, { params: { poolId: String(poolId) } });

export const listMessages = (who: Who, roomId: number, after?: number | string) =>
  who.client.call(listRoute, {
    params: { roomId: String(roomId) },
    path: after === undefined ? "/x" : `/x?after=${after}`,
  });

export const send = (who: Who, roomId: number, body: unknown, extra: Record<string, unknown> = {}) =>
  who.client.call(sendRoute, {
    params: { roomId: String(roomId) },
    method: "POST",
    body: { body, ...extra },
  });

/** ผู้ดูแลจับคู่ด้วยมือ แล้วคืน roomId + pairingId */
export async function pairUp(w: World, seniorId: number, juniorId: number) {
  const r = await w.admin.client.call(pairRoute, {
    params: { poolId: String(w.poolId) },
    method: "POST",
    body: { seniorId, juniorId },
  });
  if (r.status !== 201) throw new Error(`pair failed: ${JSON.stringify(r.body)}`);
  return { roomId: r.body.pairing.roomId as number, pairingId: r.body.pairing.id as number };
}

/**
 * บ้านที่กำลังเล่น: bee (พี่, อวตาร "Moonlight") ดูแล j1 · admin (พี่) ดูแล j2
 * bee ไม่ใช่ผู้ดูแล จึงใช้เป็น "พี่เจ้าของห้อง" ได้สะอาด
 */
export async function chatWorld() {
  const w = await makeWorld();
  const av = await w.bee.client.call(setAvatarRoute, {
    params: { poolId: String(w.poolId) },
    method: "PATCH",
    body: { avatarName: "Moonlight", avatarKey: "cat-1" },
  });
  if (av.status !== 200) throw new Error(`avatar failed: ${JSON.stringify(av.body)}`);
  const room1 = await pairUp(w, w.bee.memberId, w.j1.memberId);
  const room2 = await pairUp(w, w.admin.memberId, w.j2.memberId);
  await startPool(w.poolId);
  return { w, room1, room2 };
}

export const karmaOf = (memberId: number) =>
  db.karmaEvent.findMany({ where: { memberId }, orderBy: { id: "asc" } });
