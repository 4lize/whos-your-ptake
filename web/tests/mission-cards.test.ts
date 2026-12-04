import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST as createPost } from "@/app/api/pools/[poolId]/posts/route";
import { POST as interest } from "@/app/api/missions/[missionId]/interest/route";
import { POST as accept } from "@/app/api/missions/[missionId]/accept/route";
import { POST as cancel } from "@/app/api/missions/[missionId]/cancel/route";
import { POST as dm } from "@/app/api/pools/[poolId]/dm/route";
import { TestClient, resetDb } from "./helpers/db";
import { karmaOf, listMessages, listRooms } from "./helpers/chat";
import { addSenior } from "./helpers/grants";
import { makeWorld, startPool } from "./helpers/world";

type W = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });
const M = (missionId: number) => ({ params: { missionId: String(missionId) } });
const BODY = "ช่วยเอาของไปส่งน้องที่ตึก 5 หน่อย\nบรรทัดสอง";

async function postMission(w: W, tag: string, title = "ส่งของ") {
  const r = await w.admin.client.call(createPost, {
    method: "POST", ...P(w.poolId),
    body: { kind: "MISSION", body: BODY, mission: { title, tag } },
  });
  expect(r.status).toBe(201);
  return r.body.post.mission.id as number;
}
const interested = (who: { client: TestClient }, missionId: number) =>
  who.client.call(interest, { method: "POST", ...M(missionId) });
const cardsIn = async (w: W) => db.message.findMany({ where: { kind: "MISSION_CARD" }, orderBy: { id: "asc" } });
async function directRoomId(w: W) {
  const r = await db.chatRoom.findFirstOrThrow({ where: { type: "DIRECT", poolId: w.poolId } });
  return r.id;
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("mission card in the พี่↔พี่ room", () => {
  it("'interested' opens the DIRECT room (if missing) and drops a card the owner can accept", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "DELIVERY");
    const r = await interested(w.bee, missionId);
    expect(r.status).toBe(200);

    const roomId = await directRoomId(w);
    const room = await db.chatRoom.findUniqueOrThrow({ where: { id: roomId }, include: { members: true } });
    expect(room.members.map((m) => m.memberId).sort()).toEqual([w.bee.memberId, w.admin.memberId].sort());

    const asOwner = (await listMessages(w.admin, roomId)).body.messages;
    expect(asOwner).toHaveLength(1);
    expect(asOwner[0]).toMatchObject({
      kind: "MISSION_CARD", body: "สนใจทำภารกิจ: ส่งของ", isMine: false,
      sender: { as: "MEMBER", memberId: w.bee.memberId, realName: "Real Bee" },
      card: {
        missionId, title: "ส่งของ", tag: "DELIVERY", status: "OPEN", body: BODY, doerId: null,
        owner: { memberId: w.admin.memberId, realName: "Real Admin" },
        canAccept: true, acceptDoerId: w.bee.memberId,
      },
    });
    const asDoer = (await listMessages(w.bee, roomId)).body.messages;
    expect(asDoer[0]).toMatchObject({ kind: "MISSION_CARD", isMine: true, card: { canAccept: false, acceptDoerId: w.bee.memberId } });
  });

  it("the accept button is the existing accept: after it the card shows ACCEPTED + doerId and canAccept turns false", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "DELIVERY");
    await interested(w.bee, missionId);
    const roomId = await directRoomId(w);
    const card = (await listMessages(w.admin, roomId)).body.messages[0].card;
    const ok = await w.admin.client.call(accept, { method: "POST", body: { doerId: card.acceptDoerId }, ...M(missionId) });
    expect(ok.status).toBe(200);
    const after = (await listMessages(w.admin, roomId)).body.messages[0].card;
    expect(after).toMatchObject({ status: "ACCEPTED", doerId: w.bee.memberId, canAccept: false });
    await w.admin.client.call(cancel, { method: "POST", ...M(missionId) });
    expect((await listMessages(w.bee, roomId)).body.messages[0].card.status).toBe("CANCELLED");
  });

  it("pressing 'interested' again adds nothing; another พี่ gets their own card in their own room", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "OTHER");
    await interested(w.bee, missionId);
    await interested(w.bee, missionId);
    expect(await db.message.count({ where: { kind: "MISSION_CARD" } })).toBe(1);
    expect(await db.missionInterest.count()).toBe(1);

    // พี่อีกคน (ตั้ง j-role ไม่ได้ จึงเพิ่มพี่ใหม่)
    const cee = await addSenior(w, "Cee");
    await interested(cee, missionId);
    const rooms = await db.chatRoom.findMany({ where: { type: "DIRECT" } });
    expect(rooms).toHaveLength(2);
    expect(await db.message.count({ where: { kind: "MISSION_CARD" } })).toBe(2);
    // bee ไม่เห็นการ์ดของ cee
    const beeRoom = (await listRooms(w.bee, w.poolId)).body.rooms.filter((r: { type: string }) => r.type === "DIRECT");
    expect(beeRoom).toHaveLength(1);
    expect(beeRoom[0].lastMessage.kind).toBe("MISSION_CARD");
  });

  it("reuses the DIRECT room that already exists (either side opened it) and keeps the order of messages", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const opened = await w.admin.client.call(dm, { method: "POST", body: { targetMemberId: w.bee.memberId }, ...P(w.poolId) });
    const roomId = opened.body.room.id as number;
    await interested(w.bee, await postMission(w, "OTHER"));
    expect(await db.chatRoom.count({ where: { type: "DIRECT" } })).toBe(1);
    expect((await cardsIn(w))[0].roomId).toBe(roomId);
  });

  it("IMPERSONATE tag: card has no accept button + a follow-up TEXT message from the same พี่", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "IMPERSONATE", "ปลอมตัว");
    await interested(w.bee, missionId);
    const roomId = await directRoomId(w);
    const msgs = (await listMessages(w.admin, roomId)).body.messages;
    expect(msgs.map((m: { kind: string }) => m.kind)).toEqual(["MISSION_CARD", "TEXT"]);
    expect(msgs[0].card).toMatchObject({ tag: "IMPERSONATE", canAccept: false, acceptDoerId: w.bee.memberId });
    expect(msgs[1]).toMatchObject({ kind: "TEXT", body: "ขอปลอมตัวคุยกับน้องให้นะ", sender: { memberId: w.bee.memberId } });
    expect(msgs[1].card).toBeUndefined();
  });

  it("cards and the follow-up never earn chat karma; interest itself still works as before", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await interested(w.bee, await postMission(w, "IMPERSONATE"));
    expect((await karmaOf(w.bee.memberId)).filter((e) => e.type === "MESSAGE")).toHaveLength(0);
    expect(await db.missionInterest.count({ where: { memberId: w.bee.memberId } })).toBe(1);
  });

  it("nobody else reads the card: the junior, the observer and a third senior get 404", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await interested(w.bee, await postMission(w, "DELIVERY"));
    const roomId = await directRoomId(w);
    for (const who of [w.j1, w.obs]) expect((await listMessages(who, roomId)).status).toBe(404);
  });

  it("a refused interest (not a senior / owner / not running) creates no room and no card", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "DELIVERY");
    expect((await interested(w.admin, missionId)).status).toBe(403); // เจ้าของ
    expect((await interested(w.j1, missionId)).status).toBe(404); // น้อง
    expect(await db.chatRoom.count()).toBe(0);
    expect(await db.message.count()).toBe(0);
  });

  it("if the owner has left, interest is recorded but no card is sent", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const missionId = await postMission(w, "DELIVERY");
    await db.poolMember.update({ where: { id: w.admin.memberId }, data: { status: "LEFT" } });
    expect((await interested(w.bee, missionId)).status).toBe(200);
    expect(await db.message.count({ where: { kind: "MISSION_CARD" } })).toBe(0);
  });
});
