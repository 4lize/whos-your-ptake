// ห้องแชท: กระซิบ ซ่อนผู้ส่งจริง ห้องตัวจริง คะแนนจากข้อความ
import { describe, it, expect, afterAll } from "vitest";
import {
  messagesResponseSchema,
  openDirectResponseSchema,
  roomListResponseSchema,
  roomResponseSchema,
  sendMessageResponseSchema,
} from "../../web/lib/contracts/rooms";
import { close, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, pair, startPool } from "./helpers/world.js";

afterAll(close);

// บ้านที่เริ่มแล้ว มีคู่ 1 คู่
async function pairedWorld(options) {
  const world = await makeWorld(options);
  const [senior] = world.seniors;
  const [junior] = world.juniors;
  const { roomId } = await pair(world, senior, junior);
  await startPool(world.id);
  return { world, senior, junior, roomId };
}

const send = (client, roomId, body, extra) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const messages = async (client, roomId, query = "") =>
  messagesResponseSchema.parse((await client.get(`/api/rooms/${roomId}/messages${query}`)).body).messages;
const karma = async (client, type) =>
  (await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = ?", [client.member.id, type]))[0].n;

describe("ใครเข้าห้องได้", () => {
  it("คนนอก / พี่อื่น / ผู้ดูแลที่ไม่เกี่ยว → 404 ทุก endpoint ของห้อง", async () => {
    const { world, roomId } = await pairedWorld({ seniors: 2 });
    const outsider = await signUp();
    for (const client of [outsider, world.admin, world.seniors[1]]) {
      expectError(await client.get(`/api/rooms/${roomId}`), 404, "ROOM_NOT_FOUND");
      expectError(await client.get(`/api/rooms/${roomId}/messages`), 404, "ROOM_NOT_FOUND");
      expectError(await send(client, roomId, "hi"), 404, "ROOM_NOT_FOUND");
    }
    expectError(await outsider.get("/api/rooms/999999"), 404, "ROOM_NOT_FOUND");
  });

  it("ผู้ชมไม่มีห้อง และแชทกับใครไม่ได้", async () => {
    const { world, senior } = await pairedWorld();
    const watcher = await signUp();
    await join(world.id, world.codes.junior, watcher);
    await sql("UPDATE pool_members SET role = 'OBSERVER' WHERE id = ?", [watcher.member.id]);
    const dm = (client, target) => client.post(`/api/pools/${world.id}/dm`, { targetMemberId: target.member.id });
    expectError(await dm(watcher, senior), 403, "DM_NOT_ALLOWED");
    expectError(await dm(senior, watcher), 403, "DM_NOT_ALLOWED");
    expect((await watcher.get(`/api/pools/${world.id}/rooms`)).body).toEqual({ rooms: [] });
  });
});

describe("ห้องคู่", () => {
  it("น้องเห็นอวตาร ไม่เห็นตัวจริงพี่ก่อนเฉลย · หลังเฉลยเห็น", async () => {
    const { senior, junior, roomId, world } = await pairedWorld();
    await send(senior, roomId, "สวัสดีน้อง");
    const room = roomResponseSchema.parse((await junior.get(`/api/rooms/${roomId}`)).body).room;
    expect(room).toMatchObject({ mySeat: "JUNIOR", pairingId: null, canSend: true, canWhisper: true });
    expect(room.counterpart).toEqual({ as: "AVATAR", avatarName: senior.member.avatarName, avatarKey: "fox" });

    const raw = JSON.stringify([
      (await junior.get(`/api/rooms/${roomId}`)).body,
      (await junior.get(`/api/rooms/${roomId}/messages`)).body.messages,
      (await junior.get(`/api/pools/${world.id}/rooms`)).body,
    ]);
    expect(raw).not.toContain(senior.user.realName);
    expect(raw).not.toContain(senior.user.nickname + '"');

    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    const after = (await junior.get(`/api/rooms/${roomId}`)).body.room;
    expect(after.revealedSenior.realName).toBe(senior.user.realName);
    expect((await messages(junior, roomId))[0].realSender.memberId).toBe(senior.member.id);
  });

  it("ส่ง: ตรวจข้อความ · ก่อนเริ่มส่งไม่ได้ · หลังย้ายคู่ห้องเก่าอ่านได้อย่างเดียว", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    const first = await pair(world, a, junior);
    expectError(await send(a, first.roomId, "hi"), 409, "CHAT_NOT_STARTED");
    await startPool(world.id);

    const empty = await send(a, first.roomId, "   ");
    expectError(empty, 400, "VALIDATION_ERROR");
    expect(empty.body.error.details).toEqual([{ path: "body", message: "กรุณาพิมพ์ข้อความ" }]);
    expectError(await send(a, first.roomId, "x".repeat(2001)), 400, "VALIDATION_ERROR");
    expectError(await send(a, first.roomId, "hi", { isWhisper: "yes" }), 400, "VALIDATION_ERROR");

    const sent = await send(a, first.roomId, " ก่อนย้าย ");
    expect(sent.status).toBe(201);
    expect(sendMessageResponseSchema.parse(sent.body).message).toMatchObject({ body: "ก่อนย้าย", isMine: true, side: "SENIOR" });

    await pair(world, b, junior);
    expectError(await send(junior, first.roomId, "ยังอยู่ไหม"), 409, "ROOM_CLOSED");
    expect((await messages(junior, first.roomId)).map((m) => m.body)).toEqual(["ก่อนย้าย"]);
    const list = roomListResponseSchema.parse((await junior.get(`/api/pools/${world.id}/rooms`)).body).rooms;
    expect(list.map((r) => r.closed)).toEqual([false, true]); // ห้องเปิดอยู่ก่อน
    expect(list[1].lastMessage.body).toBe("ก่อนย้าย");
  });

  it("เปิดห้อง = 30 ล่าสุด · ?after= ได้เฉพาะที่ใหม่กว่า เรียงเก่า→ใหม่", async () => {
    const { junior, roomId } = await pairedWorld();
    for (let i = 1; i <= 33; i++) await send(junior, roomId, `ข้อความ ${i}`);
    const latest = await messages(junior, roomId);
    expect(latest.map((m) => m.body)).toEqual(Array.from({ length: 30 }, (_, i) => `ข้อความ ${i + 4}`));
    const newer = await messages(junior, roomId, `?after=${latest[27].id}`);
    expect(newer.map((m) => m.body)).toEqual(["ข้อความ 32", "ข้อความ 33"]);
    expect(await messages(junior, roomId, "?after=0")).toHaveLength(33);
    for (const bad of ["abc", "-1", "1.5"]) {
      expectError(await junior.get(`/api/rooms/${roomId}/messages?after=${bad}`), 400, "VALIDATION_ERROR");
    }
  });

  it("คะแนนจากข้อความ: นับสูงสุด 10 ต่อวัน กระซิบไม่นับ", async () => {
    const { senior, junior, roomId } = await pairedWorld();
    await send(junior, roomId, "ลับ", { isWhisper: true });
    expect(await karma(junior, "MESSAGE")).toBe(0);
    for (let i = 0; i < 12; i++) await send(junior, roomId, "hi");
    expect(await karma(junior, "MESSAGE")).toBe(10);
    await send(senior, roomId, "hi");
    expect(await karma(senior, "MESSAGE")).toBe(1);
  });
});

describe("ห้องตัวจริง (DIRECT)", () => {
  const dm = (world, client, target) => client.post(`/api/pools/${world.id}/dm`, { targetMemberId: target.member.id });

  it("พี่เริ่มทักน้องไม่ได้ แต่ตอบห้องที่น้องเปิดไว้ได้ · เปิดซ้ำได้ห้องเดิม · ไม่มีกระซิบ", async () => {
    const { world, senior, junior } = await pairedWorld();
    expectError(await dm(world, senior, junior), 403, "DM_NOT_ALLOWED");
    expectError(await dm(world, senior, senior), 403, "DM_NOT_ALLOWED");
    expectError(await dm(world, senior, { member: { id: 999999 } }), 404, "MEMBER_NOT_FOUND");

    const created = await dm(world, junior, senior);
    expect(created.status).toBe(201);
    const { room } = openDirectResponseSchema.parse(created.body);
    expect(room).toMatchObject({ type: "DIRECT", mySeat: "SENIOR", counterpartRole: "SENIOR", canWhisper: false });

    const reply = await dm(world, senior, junior);
    expect([reply.status, reply.body.room.id]).toEqual([200, room.id]);
    expectError(await send(junior, room.id, "ลับ", { isWhisper: true }), 403, "WHISPER_NOT_ALLOWED");
    expect((await send(senior, room.id, "ว่าไง")).status).toBe(201);
    const [message] = await messages(junior, room.id);
    expect(message).toMatchObject({ side: "JUNIOR", isMine: false, sender: { as: "MEMBER", memberId: senior.member.id } });
    expectError(await world.admin.get(`/api/rooms/${room.id}`), 404, "ROOM_NOT_FOUND");
  });

  it("สองฝ่ายเปิดพร้อมกัน → ได้ห้องเดียว", async () => {
    const { world, senior } = await pairedWorld();
    const [a, b] = await Promise.all([dm(world, world.admin, senior), dm(world, senior, world.admin)]);
    expect(a.body.room.id).toBe(b.body.room.id);
    expect([a.status, b.status].sort()).toEqual([200, 201]);
  });
});
