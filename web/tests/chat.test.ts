import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { resetDb } from "./helpers/db";
import { makeWorld, revealPool, signUp } from "./helpers/world";
import {
  chatWorld, getRoom, karmaOf, listMessages, listRooms, pairUp, send,
} from "./helpers/chat";

type Msg = { id: number; body: string; side: string; isMine: boolean; isWhisper: boolean };
const bodies = (r: { body: { messages: Msg[] } }) => r.body.messages.map((m) => m.body);

describe("chat", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("senior and junior talk; polling with ?after returns only newer messages", async () => {
    const { w, room1 } = await chatWorld();
    const first = await send(w.bee, room1.roomId, "hello junior");
    expect(first.status).toBe(201);
    expect(first.body.message).toMatchObject({ body: "hello junior", side: "SENIOR", isMine: true });
    await send(w.j1, room1.roomId, "hello senior");

    const all = await listMessages(w.j1, room1.roomId);
    expect(all.status).toBe(200);
    expect(bodies(all)).toEqual(["hello junior", "hello senior"]);
    expect(all.body.messages[1]).toMatchObject({ side: "JUNIOR", isMine: true });
    expect(all.body.messages[0]).toMatchObject({ side: "SENIOR", isMine: false });
    expect(typeof all.body.serverTime).toBe("string");

    const next = await listMessages(w.bee, room1.roomId, all.body.messages[0].id);
    expect(bodies(next)).toEqual(["hello senior"]);
    expect(bodies(await listMessages(w.bee, room1.roomId, all.body.messages[1].id))).toEqual([]);
  });

  it("without ?after returns the latest 30 oldest-first; with ?after pages forward without gaps", async () => {
    const { w, room1 } = await chatWorld();
    await db.message.createMany({
      data: Array.from({ length: 130 }, (_, i) => ({
        roomId: room1.roomId, senderId: w.j1.memberId, body: `m${i + 1}`,
      })),
    });
    const latest = await listMessages(w.j1, room1.roomId);
    expect(latest.body.messages).toHaveLength(30);
    expect(latest.body.messages[0].body).toBe("m101");
    expect(latest.body.messages[29].body).toBe("m130");

    const page = await listMessages(w.j1, room1.roomId, 0);
    expect(page.body.messages).toHaveLength(100);
    expect(page.body.messages[0].body).toBe("m1");
    const rest = await listMessages(w.j1, room1.roomId, page.body.messages[99].id);
    expect(rest.body.messages).toHaveLength(30);
    expect((await listMessages(w.j1, room1.roomId, "abc")).status).toBe(400);
  });

  it("nobody outside the room can see or send: other senior, other junior, observer, outsider → 404", async () => {
    const { w, room1 } = await chatWorld();
    const outsider = { client: (await signUp("Out")).client, memberId: 0 };
    // admin เป็นพี่ + ผู้ดูแล แต่ไม่ใช่สมาชิกห้องนี้ → อ่านแชทคนอื่นไม่ได้
    for (const who of [w.admin, w.j2, w.obs, outsider]) {
      expect((await getRoom(who, room1.roomId)).status).toBe(404);
      expect((await listMessages(who, room1.roomId)).status).toBe(404);
      expect((await send(who, room1.roomId, "intrude")).status).toBe(404);
    }
    expect((await getRoom(w.bee, 99999)).status).toBe(404);
    expect(await db.message.count()).toBe(0);
    // ไม่ล็อกอิน = 401
    const anon = { client: new (await import("./helpers/db")).TestClient(), memberId: 0 };
    expect((await listMessages(anon, room1.roomId)).status).toBe(401);
  });

  it("cannot send before the activity starts (409), body is validated (400)", async () => {
    const w = await makeWorld();
    const { roomId } = await pairUp(w, w.bee.memberId, w.j1.memberId);
    const early = await send(w.bee, roomId, "too soon");
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("CHAT_NOT_STARTED");
    expect((await getRoom(w.bee, roomId)).body.room).toMatchObject({ canSend: false, canWhisper: false });
    expect((await listMessages(w.j1, roomId)).status).toBe(200);

    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date(Date.now() - 1000) } });
    expect((await send(w.bee, roomId, "   ")).status).toBe(400);
    expect((await send(w.bee, roomId, "x".repeat(2001))).status).toBe(400);
    expect((await send(w.bee, roomId, 5)).status).toBe(400);
    expect((await send(w.bee, roomId, "x".repeat(2000))).status).toBe(201);
  });

  it("junior never receives the senior's identity before reveal (room list, header, messages)", async () => {
    const { w, room1 } = await chatWorld();
    await send(w.bee, room1.roomId, "guess who");
    await send(w.bee, room1.roomId, "psst", { isWhisper: true });
    await send(w.j1, room1.roomId, "who are you");
    const sent = [
      await listRooms(w.j1, w.poolId),
      await getRoom(w.j1, room1.roomId),
      await listMessages(w.j1, room1.roomId),
    ];
    for (const r of sent) {
      expect(r.status).toBe(200);
      const text = JSON.stringify(r.body);
      expect(text).not.toMatch(/Real Bee|"Bee"|bee@example/);
      expect(text).not.toMatch(/realSender|revealedSenior|impersonatedBy|senderId|grantId|seniorId/);
    }
    const msgs = sent[2].body.messages;
    expect(msgs[0].sender).toEqual({ as: "AVATAR", avatarName: "Moonlight", avatarKey: "cat-1" });
    expect(msgs[2].sender).toMatchObject({ as: "MEMBER", memberId: w.j1.memberId, nickname: "Jun1" });
    expect(sent[1].body.room).toMatchObject({
      mySeat: "JUNIOR",
      pairingId: null,
      counterpart: { as: "AVATAR", avatarName: "Moonlight", avatarKey: "cat-1" },
      canSend: true,
      canWhisper: true,
    });

    // ฝั่งพี่เห็นน้องเป็นโปรไฟล์จริง
    const seniorRoom = (await getRoom(w.bee, room1.roomId)).body.room;
    expect(seniorRoom).toMatchObject({
      mySeat: "SENIOR",
      pairingId: room1.pairingId,
      counterpart: { as: "MEMBER", memberId: w.j1.memberId, realName: "Real Jun1" },
      avatar: { avatarName: "Moonlight", avatarKey: "cat-1" },
    });
  });

  it("after reveal the junior sees the real senior; chat still works but earns nothing", async () => {
    const { w, room1 } = await chatWorld();
    await send(w.bee, room1.roomId, "before");
    await revealPool(w.poolId);
    const msgs = (await listMessages(w.j1, room1.roomId)).body.messages;
    expect(msgs[0].realSender).toMatchObject({ memberId: w.bee.memberId, realName: "Real Bee" });
    expect((await getRoom(w.j1, room1.roomId)).body.room.revealedSenior).toMatchObject({ realName: "Real Bee" });

    const before = (await karmaOf(w.bee.memberId)).length;
    expect((await send(w.bee, room1.roomId, "after")).status).toBe(201);
    expect((await karmaOf(w.bee.memberId)).length).toBe(before);
  });

  it("whispers are visible to the pair and never earn points; normal messages do", async () => {
    const { w, room1 } = await chatWorld();
    const whisper = await send(w.bee, room1.roomId, "secret", { isWhisper: true });
    expect(whisper.status).toBe(201);
    expect(whisper.body.message.isWhisper).toBe(true);
    expect(await karmaOf(w.bee.memberId)).toHaveLength(0);

    const normal = await send(w.bee, room1.roomId, "public");
    await send(w.j1, room1.roomId, "reply");
    expect(await karmaOf(w.bee.memberId)).toMatchObject([{ type: "MESSAGE", sourceId: normal.body.message.id }]);
    expect(await karmaOf(w.j1.memberId)).toHaveLength(1);
    expect(bodies(await listMessages(w.j1, room1.roomId))).toEqual(["secret", "public", "reply"]);
  });

  it("room list: only my rooms, with the last message", async () => {
    const { w, room1, room2 } = await chatWorld();
    await send(w.bee, room1.roomId, "one");
    await send(w.j1, room1.roomId, "two");
    const bee = (await listRooms(w.bee, w.poolId)).body.rooms;
    expect(bee.map((r: { id: number }) => r.id)).toEqual([room1.roomId]);
    expect(bee[0].lastMessage).toMatchObject({ body: "two", side: "JUNIOR" });
    const admin = (await listRooms(w.admin, w.poolId)).body.rooms;
    expect(admin.map((r: { id: number }) => r.id)).toEqual([room2.roomId]);
    expect(admin[0].lastMessage).toBeNull();
    expect((await listRooms(w.obs, w.poolId)).body.rooms).toEqual([]);
    const outsider = { client: (await signUp("Out")).client, memberId: 0 };
    expect((await listRooms(outsider, w.poolId)).status).toBe(404);
  });

  it("after re-pairing, the old room stays readable but closed; the new room works", async () => {
    const { w, room1 } = await chatWorld();
    await send(w.j1, room1.roomId, "old chat");
    const moved = await pairUp(w, w.admin.memberId, w.j1.memberId); // j1 ย้ายไปอยู่กับ admin
    const old = (await getRoom(w.bee, room1.roomId)).body.room;
    expect(old).toMatchObject({ closed: true, canSend: false, canWhisper: false });
    expect(bodies(await listMessages(w.j1, room1.roomId))).toEqual(["old chat"]);
    const refused = await send(w.j1, room1.roomId, "still there?");
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("ROOM_CLOSED");
    expect((await send(w.j1, moved.roomId, "hi new senior")).status).toBe(201);
    const mine = (await listRooms(w.j1, w.poolId)).body.rooms;
    expect(mine.map((r: { id: number }) => r.id)).toEqual([moved.roomId, room1.roomId]); // ห้องที่เปิดอยู่ก่อน
  });
});
