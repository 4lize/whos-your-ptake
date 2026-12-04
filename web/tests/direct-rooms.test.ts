import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST as dm } from "@/app/api/pools/[poolId]/dm/route";
import { TestClient, resetDb } from "./helpers/db";
import { chatWorld, getRoom, karmaOf, listMessages, listRooms, send } from "./helpers/chat";
import { makeWorld, signUp, startPool } from "./helpers/world";

type W = Awaited<ReturnType<typeof chatWorld>>["w"];
type Who = { client: TestClient; memberId: number };
const open = (who: Who, w: W, targetMemberId: unknown) =>
  who.client.call(dm, { method: "POST", body: { targetMemberId }, params: { poolId: String(w.poolId) } });

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("POST /api/pools/:poolId/dm (open a real-name room)", () => {
  it("senior ↔ senior: 201 first, 200 after (same room from either side); dmKey is unique per pair", async () => {
    const { w } = await chatWorld();
    const a = await open(w.bee, w, w.admin.memberId);
    expect(a.status).toBe(201);
    expect(a.body.room).toMatchObject({
      type: "DIRECT", pairingId: null, mySeat: "SENIOR", counterpartRole: "SENIOR",
      closed: false, canSend: true, canWhisper: false,
      avatar: { avatarName: null, avatarKey: null },
      counterpart: { as: "MEMBER", memberId: w.admin.memberId, realName: "Real Admin", nickname: "Admin" },
    });
    expect(a.body.room.grant).toBeUndefined();
    const again = await open(w.bee, w, w.admin.memberId);
    const reverse = await open(w.admin, w, w.bee.memberId);
    expect([again.status, reverse.status]).toEqual([200, 200]);
    expect(again.body.room.id).toBe(a.body.room.id);
    expect(reverse.body.room.id).toBe(a.body.room.id);
    expect(reverse.body.room.counterpart).toMatchObject({ memberId: w.bee.memberId, realName: "Real Bee" });
    const row = await db.chatRoom.findUniqueOrThrow({ where: { id: a.body.room.id }, include: { members: true } });
    const [lo, hi] = [w.bee.memberId, w.admin.memberId].sort((x, y) => x - y);
    expect(row).toMatchObject({ type: "DIRECT", pairingId: null, dmKey: `${w.poolId}:${lo}:${hi}` });
    expect(row.members.map((m) => m.memberId).sort()).toEqual([lo, hi]);
  });

  it("junior ↔ junior works; junior → senior works; senior can't START a chat with a junior", async () => {
    const { w } = await chatWorld();
    const jj = await open(w.j1, w, w.j2.memberId);
    expect([jj.status, jj.body.room.counterpartRole]).toEqual([201, "JUNIOR"]);

    const guess = await open(w.j1, w, w.admin.memberId); // น้องทักพี่ที่เดา
    expect([guess.status, guess.body.room.counterpartRole]).toEqual([201, "SENIOR"]);

    const refused = await open(w.bee, w, w.j2.memberId); // พี่ทักน้องเอง → เฉลยว่าเป็นพี่
    expect([refused.status, refused.body.error.code]).toEqual([403, "DM_NOT_ALLOWED"]);
    expect(await db.chatRoom.count({ where: { type: "DIRECT" } })).toBe(2);

    // น้องเปิดไว้แล้ว → พี่ตอบในห้องนั้นได้ (ได้ห้องเดิม)
    const reply = await open(w.admin, w, w.j1.memberId);
    expect([reply.status, reply.body.room.id]).toEqual([200, guess.body.room.id]);
    expect(reply.body.room).toMatchObject({ counterpartRole: "JUNIOR", counterpart: { realName: "Real Jun1" } });
  });

  it("refusals: observer, self, observer target, unknown / other-pool member, left member, outsider, anonymous, bad body", async () => {
    const { w } = await chatWorld();
    const obs = await open(w.obs, w, w.bee.memberId);
    expect([obs.status, obs.body.error.code]).toEqual([403, "DM_NOT_ALLOWED"]);
    expect((await open(w.bee, w, w.bee.memberId)).status).toBe(403);
    expect((await open(w.bee, w, w.obs.memberId)).status).toBe(403);
    expect((await open(w.bee, w, 999999)).status).toBe(404);
    expect((await open(w.bee, w, "x")).status).toBe(400);
    expect((await open(w.bee, w, undefined)).status).toBe(400);

    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { status: "LEFT" } });
    expect((await open(w.j1, w, w.j2.memberId)).status).toBe(404);

    const outsider = await signUp("Out");
    expect((await open({ client: outsider.client, memberId: 0 }, w, w.bee.memberId)).status).toBe(404);
    expect((await open({ client: new TestClient(), memberId: 0 }, w, w.bee.memberId)).status).toBe(401);

    // สมาชิกของบ้านอื่น ไม่ใช่เป้าหมายที่ถูกต้อง
    const other = await signUp("Other");
    const otherPool = await other.client.call((await import("@/app/api/pools/route")).POST, {
      method: "POST",
      body: { name: "อีกบ้าน", startAt: new Date(Date.now() + 1e8).toISOString(), endAt: new Date(Date.now() + 1e9).toISOString() },
    });
    expect((await open(w.bee, w, otherPool.body.member.id)).status).toBe(404);
    expect(await db.chatRoom.count({ where: { type: "DIRECT" } })).toBe(0);
  });

  it("two people opening at the same moment still end up with one room", async () => {
    const { w } = await chatWorld();
    const [x, y] = await Promise.all([open(w.bee, w, w.admin.memberId), open(w.admin, w, w.bee.memberId)]);
    expect([x.status, y.status].sort()).toEqual([200, 201]);
    expect(x.body.room.id).toBe(y.body.room.id);
    expect(await db.chatRoom.count({ where: { type: "DIRECT" } })).toBe(1);
  });
});

describe("chatting in a DIRECT room", () => {
  it("both sides read/send in real names; polling works; side = mine/theirs; no impersonation fields", async () => {
    const { w } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    const a = await send(w.bee, roomId, "สวัสดีพี่แอดมิน");
    expect(a.status).toBe(201);
    expect(a.body.message).toMatchObject({
      kind: "TEXT", body: "สวัสดีพี่แอดมิน", isMine: true, side: "SENIOR", isWhisper: false,
      sender: { as: "MEMBER", memberId: w.bee.memberId, realName: "Real Bee", nickname: "Bee" },
    });
    await send(w.admin, roomId, "ว่าไง");

    const seenByBee = await listMessages(w.bee, roomId);
    expect(seenByBee.body.messages.map((m: { body: string; isMine: boolean; side: string }) => [m.body, m.isMine, m.side])).toEqual([
      ["สวัสดีพี่แอดมิน", true, "SENIOR"],
      ["ว่าไง", false, "JUNIOR"],
    ]);
    expect(seenByBee.body.messages[1].sender).toMatchObject({ as: "MEMBER", realName: "Real Admin" });
    for (const m of seenByBee.body.messages) {
      expect(m.impersonatedBy).toBeUndefined();
      expect(m.realSender).toBeUndefined();
    }
    const seenByAdmin = await listMessages(w.admin, roomId);
    expect(seenByAdmin.body.messages[0]).toMatchObject({ isMine: false, side: "JUNIOR", sender: { realName: "Real Bee" } });
    const polled = await listMessages(w.bee, roomId, seenByBee.body.messages[0].id);
    expect(polled.body.messages.map((m: { body: string }) => m.body)).toEqual(["ว่าไง"]);
    expect((await getRoom(w.bee, roomId)).body.room.type).toBe("DIRECT");
  });

  it("nobody else gets in: third senior, the pair's junior, observer, outsider → 404 (read and send)", async () => {
    const { w } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    await send(w.bee, roomId, "ลับเฉพาะพี่");
    const outsider = await signUp("Out");
    for (const who of [w.j1, w.j2, w.obs, { client: outsider.client, memberId: 0 }]) {
      expect((await listMessages(who, roomId)).status).toBe(404);
      expect((await send(who, roomId, "แอบ")).status).toBe(404);
      expect((await getRoom(who, roomId)).status).toBe(404);
    }
    expect(await db.message.count({ where: { roomId } })).toBe(1);
  });

  it("an impersonation grant never opens a DIRECT room (and the owner's DIRECT room has no impersonator seat)", async () => {
    const { w, room1 } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    await db.impersonationGrant.create({
      data: {
        poolId: w.poolId, pairingId: room1.pairingId, impersonatorId: w.admin.memberId, status: "ACTIVE",
        activePairingId: room1.pairingId, acceptedAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    // admin เป็นสมาชิกห้องอยู่แล้ว (ห้องตัวจริงของตัวเอง) ใช้ได้ แต่ห้อง DIRECT ของ bee กับคนอื่นต้องเข้าไม่ได้
    const cee = await signUp("Cee");
    const { joinWith } = await import("./helpers/world");
    const r = await joinWith(cee.client, w.codes.senior);
    await db.impersonationGrant.updateMany({ data: { impersonatorId: r.body.member.id } });
    expect((await listMessages({ client: cee.client, memberId: r.body.member.id }, roomId)).status).toBe(404);
  });

  it("🟡 when the other person has left the house the room disappears for the one who stays (404), no history kept", async () => {
    const { w } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    await send(w.bee, roomId, "ก่อนออก");
    await db.poolMember.update({ where: { id: w.admin.memberId }, data: { status: "LEFT" } });
    expect((await listMessages(w.bee, roomId)).status).toBe(404);
    expect((await send(w.bee, roomId, "ยังอยู่ไหม")).status).toBe(404);
    expect((await listRooms(w.bee, w.poolId)).body.rooms.some((r: { id: number }) => r.id === roomId)).toBe(false);
  });

  it("whispers are refused (403) and nothing is stored", async () => {
    const { w } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    const r = await send(w.bee, roomId, "กระซิบ", { isWhisper: true });
    expect([r.status, r.body.error.code]).toEqual([403, "WHISPER_NOT_ALLOWED"]);
    expect(await db.message.count({ where: { roomId } })).toBe(0);
  });

  it("junior ↔ junior: the pair's avatar room stays separate and untouched", async () => {
    const { w, room1 } = await chatWorld();
    const roomId = (await open(w.j1, w, w.j2.memberId)).body.room.id as number;
    await send(w.j1, roomId, "เราคุยกัน");
    expect((await listMessages(w.j2, roomId)).body.messages).toHaveLength(1);
    expect((await listMessages(w.j1, room1.roomId)).body.messages).toHaveLength(0);
    expect((await listMessages(w.bee, room1.roomId)).body.messages).toHaveLength(0);
  });

  it("a junior's real-name DM to a senior never shows in the avatar room, and the senior sees real name of the junior", async () => {
    const { w, room1 } = await chatWorld();
    const roomId = (await open(w.j1, w, w.bee.memberId)).body.room.id as number; // เดาว่า bee คือพี่
    expect(roomId).not.toBe(room1.roomId);
    await send(w.j1, roomId, "พี่ใช่ไหม");
    const seen = await listMessages(w.bee, roomId);
    expect(seen.body.messages[0]).toMatchObject({ sender: { as: "MEMBER", realName: "Real Jun1" }, isMine: false });
  });

  it("before the activity starts the room opens but sending says CHAT_NOT_STARTED", async () => {
    const w = await makeWorld(); // บ้านยังไม่เริ่ม
    const roomId = (await open(w.bee, w as never, w.admin.memberId)).body.room.id as number;
    const r = await send(w.bee, roomId, "เร็วไป");
    expect([r.status, r.body.error.code]).toEqual([409, "CHAT_NOT_STARTED"]);
    await startPool(w.poolId);
    expect((await send(w.bee, roomId, "ได้แล้ว")).status).toBe(201);
  });

  it("karma: DIRECT messages earn MESSAGE points under the same daily cap as the avatar room", async () => {
    const { w, room1 } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    for (let i = 0; i < 6; i++) await send(w.bee, room1.roomId, `คู่ ${i}`);
    for (let i = 0; i < 6; i++) await send(w.bee, roomId, `ตรง ${i}`);
    const events = (await karmaOf(w.bee.memberId)).filter((e) => e.type === "MESSAGE");
    expect(events).toHaveLength(10); // เพดานรวมวันละ 10 ครั้ง ไม่แยกตามห้อง
    const direct = await db.message.findMany({ where: { roomId } });
    expect(events.some((e) => direct.some((m) => m.id === e.sourceId))).toBe(true);
  });

  it("GET /rooms lists DIRECT rooms for both sides only, with the last message and real-name counterpart", async () => {
    const { w, room1 } = await chatWorld();
    const roomId = (await open(w.bee, w, w.admin.memberId)).body.room.id as number;
    await send(w.admin, roomId, "ข้อความล่าสุด");
    const mine = await listRooms(w.bee, w.poolId);
    const direct = mine.body.rooms.find((r: { id: number }) => r.id === roomId);
    expect(direct).toMatchObject({
      type: "DIRECT", counterpart: { realName: "Real Admin" },
      lastMessage: { body: "ข้อความล่าสุด", sender: { as: "MEMBER", realName: "Real Admin" } },
    });
    expect(mine.body.rooms.find((r: { id: number }) => r.id === room1.roomId)).toMatchObject({ type: "PAIR" });
    for (const who of [w.j1, w.j2, w.obs]) {
      expect((await listRooms(who, w.poolId)).body.rooms.some((r: { id: number }) => r.id === roomId)).toBe(false);
    }
  });
});
