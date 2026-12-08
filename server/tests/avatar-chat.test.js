// ห้องอวตาร: พี่ใช้อวตารทักน้องที่ไม่ใช่คู่ (เจ้าของ 2026-12-06)
// เรื่องที่พลาดไม่ได้: ก่อนเฉลย น้องต้องไม่ได้ตัวจริงของพี่จากคำตอบไหนเลย
import { describe, it, expect, afterAll } from "vitest";
import {
  messagesResponseSchema,
  openAvatarChatResponseSchema,
  roomListResponseSchema,
  roomResponseSchema,
  sendMessageResponseSchema,
} from "../../web/lib/contracts/rooms";
import { Client, close, signUp, sql } from "./helpers/api.js";
import { breakAvatarFill, expectError, join, joinJunior, joinSenior, makeWorld, pair, setTimes, startPool } from "./helpers/world.js";

afterAll(close);

const open = (client, world, target) =>
  client.post(`/api/pools/${world.id}/avatar-chat`, { targetMemberId: target.member.id });
const openRoom = async (client, world, target, status = 201) => {
  const res = await open(client, world, target);
  expect(res.status).toBe(status);
  return openAvatarChatResponseSchema.parse(res.body).room;
};
const dm = (client, world, target) => client.post(`/api/pools/${world.id}/dm`, { targetMemberId: target.member.id });
const send = (client, roomId, body, extra) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const sent = async (client, roomId, body) => {
  const res = await send(client, roomId, body);
  expect(res.status).toBe(201);
  return sendMessageResponseSchema.parse(res.body).message;
};
const getRoom = async (client, roomId) =>
  roomResponseSchema.parse((await client.get(`/api/rooms/${roomId}`)).body).room;
const listRooms = async (client, world) =>
  roomListResponseSchema.parse((await client.get(`/api/pools/${world.id}/rooms`)).body).rooms;
const messages = async (client, roomId, query = "") =>
  messagesResponseSchema.parse((await client.get(`/api/rooms/${roomId}/messages${query}`)).body).messages;
const avatarRoomCount = async (poolId) =>
  (await sql("SELECT COUNT(*) AS n FROM chat_rooms WHERE pool_id = ? AND type = 'AVATAR'", [poolId]))[0].n;
const setRole = (client, role) => sql("UPDATE pool_members SET role = ? WHERE id = ?", [role, client.member.id]);
const messageKarma = async (client) =>
  (await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = 'MESSAGE'", [client.member.id]))[0].n;

// พี่ 2 (a, b) น้อง 2 (x, y) · a คู่กับ x · ถ้า running = เริ่มแล้ว และ b คู่กับ y ด้วย (คนไม่มีคู่จะเหลือสิทธิ์ผู้ชม)
async function house({ running = false } = {}) {
  const world = await makeWorld({ seniors: 2, juniors: 2 });
  const [a, b] = world.seniors;
  const [x, y] = world.juniors;
  await pair(world, a, x);
  if (running) {
    await pair(world, b, y);
    await startPool(world.id);
  }
  return { world, a, b, x, y };
}

// ใส่ข้อมูลตัวจริงให้ครบทุกช่องด้วยค่าที่ไม่ซ้ำใคร แล้วเช็กว่าไม่โผล่
async function markReal(client) {
  const tag = `ลับ${client.member.id}x${Date.now()}`;
  const real = {
    realName: `${tag}ชื่อ`,
    nickname: `${tag}เล่น`,
    photoKey: `k${client.member.id}-secret`,
    photoUrl: `https://secret.example/${client.member.id}.png`,
    contact1: `${tag}ไลน์`,
    contact2: `${tag}ไอจี`,
    email: `secret${client.member.id}.${Date.now()}@example.com`,
  };
  await sql(
    "UPDATE users SET real_name = ?, nickname = ?, photo_key = ?, photo_url = ?, contact1 = ?, contact2 = ?, email = ? WHERE id = ?",
    [...Object.values(real), client.user.id],
  );
  return real;
}

// ช่องที่ใช้ชี้ตัวคน ต้องไม่มีค่าเป็น id ของพี่ (เทียบเลขดิบในข้อความไม่ได้ เพราะชนกับ id ห้อง/ข้อความ)
const ID_KEYS = ["memberId", "senderId", "seniorId", "userId", "doerId", "authorId", "acceptDoerId"];
function assertHides(payload, senior, real) {
  const text = JSON.stringify(payload);
  for (const value of Object.values(real)) expect(text).not.toContain(value);
  JSON.parse(text, (key, value) => {
    if (ID_KEYS.includes(key)) expect([key, value]).not.toEqual([key, senior.member.id]);
    if (["realName", "nickname", "role", "counterpartRole", "contact1", "contact2", "email"].includes(key)) {
      // เหลือได้แค่ข้อมูลของน้องเอง
      expect(String(value)).not.toContain("ลับ" + senior.member.id + "x");
    }
    return value;
  });
}

// ทุกคำตอบที่น้องดึงได้เกี่ยวกับห้องนี้
async function juniorPayloads(junior, world, roomId) {
  const urls = [
    `/api/pools/${world.id}/rooms`,
    `/api/rooms/${roomId}`,
    `/api/rooms/${roomId}/messages`,
    `/api/rooms/${roomId}/messages?after=0`,
  ];
  const out = [];
  for (const url of urls) {
    const res = await junior.get(url);
    expect(res.status).toBe(200);
    out.push(res.body);
  }
  return out;
}

describe("เปิดห้องอวตาร", () => {
  it("พี่ → น้องที่ไม่ใช่คู่: 201 แล้วเปิดซ้ำได้ห้องเดิม 200 · พี่เห็นน้องตัวจริง", async () => {
    const { world, a, y } = await house();
    const room = await openRoom(a, world, y);
    expect(room).toMatchObject({
      type: "AVATAR",
      mySeat: "SENIOR",
      pairingId: null,
      canSend: true,
      canWhisper: false,
      closed: false,
    });
    expect(room.counterpart).toMatchObject({ as: "MEMBER", memberId: y.member.id, realName: y.user.realName });
    expect(room.avatar.avatarName).toBe(a.member.avatarName);
    expect(room.blocked).toBeUndefined();
    expect((await openRoom(a, world, y, 200)).id).toBe(room.id);
    expect(await avatarRoomCount(world.id)).toBe(1);

    const [row] = await sql("SELECT dm_key AS dmKey, pairing_id AS pairingId FROM chat_rooms WHERE id = ?", [room.id]);
    expect(row).toEqual({ dmKey: `${world.id}:A:${a.member.id}:${y.member.id}`, pairingId: null });
    const members = await sql("SELECT member_id AS id FROM chat_room_members WHERE room_id = ? ORDER BY member_id", [room.id]);
    expect(members.map((m) => m.id)).toEqual([a.member.id, y.member.id].sort((p, q) => p - q));
  });

  it("เปิดพร้อมกันหลายครั้ง = ห้องเดียว", async () => {
    const { world, a, y } = await house();
    const results = await Promise.all([open(a, world, y), open(a, world, y), open(a, world, y)]);
    expect(results.every((r) => [200, 201].includes(r.status))).toBe(true);
    expect(new Set(results.map((r) => r.body.room.id)).size).toBe(1);
    expect(await avatarRoomCount(world.id)).toBe(1);
  });

  it("น้องของตัวเอง → ได้ห้องคู่เดิม ไม่สร้างห้องอวตาร", async () => {
    const { world, a, x } = await house();
    const [pairRoom] = await listRooms(a, world);
    const room = await openRoom(a, world, x, 200);
    expect(room).toMatchObject({ id: pairRoom.id, type: "PAIR" });
    expect(await avatarRoomCount(world.id)).toBe(0);
  });

  it("น้องเปิดเองไม่ได้ · ผู้สังเกตการณ์และพี่ไม่มีอวตารเปิดไม่ได้", async () => {
    const { world, a, b, x, y } = await house();
    for (const target of [a, y]) expectError(await open(x, world, target), 403, "AVATAR_CHAT_NOT_ALLOWED");

    // พี่ไม่มีอวตาร: ปกติถูกเติมให้ตอนเปิดบ้าน จึงต้องจำลองว่าเติมไม่สำเร็จ ด่านนี้ถึงทำงาน
    await sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL WHERE id = ?", [b.member.id]);
    const restore = breakAvatarFill();
    try {
      expectError(await open(b, world, y), 403, "AVATAR_CHAT_NOT_ALLOWED");
    } finally {
      restore();
    }

    await setRole(b, "OBSERVER");
    expectError(await open(b, world, y), 403, "AVATAR_CHAT_NOT_ALLOWED");
    expect(await avatarRoomCount(world.id)).toBe(0);
  });

  it("เป้าต้องเป็นน้องที่ยังอยู่ในบ้านเดียวกัน", async () => {
    const { world, a, b, y } = await house();
    for (const target of [a, b]) expectError(await open(a, world, target), 403, "AVATAR_CHAT_NOT_ALLOWED");

    const other = await makeWorld();
    expectError(await open(a, world, other.juniors[0]), 404, "MEMBER_NOT_FOUND");
    expectError(await open(other.seniors[0], world, y), 404, "POOL_NOT_FOUND");
    expectError(await open(new Client(), world, y), 401, "UNAUTHORIZED");
    expectError(await a.post(`/api/pools/${world.id}/avatar-chat`, {}), 400, "VALIDATION_ERROR");

    await setRole(y, "OBSERVER");
    expectError(await open(a, world, y), 403, "AVATAR_CHAT_NOT_ALLOWED");
    await sql("UPDATE pool_members SET role = 'JUNIOR', status = 'LEFT' WHERE id = ?", [y.member.id]);
    expectError(await open(a, world, y), 404, "MEMBER_NOT_FOUND");
  });

  it("เฉลยแล้วเปิดไม่ได้", async () => {
    const { world, a, x, y } = await house();
    await setTimes(world.id, -2, -1);
    for (const target of [x, y]) expectError(await open(a, world, target), 403, "AVATAR_CHAT_NOT_ALLOWED");
    expect(await avatarRoomCount(world.id)).toBe(0);
  });

  it("หลังเริ่ม: พี่ที่ไม่มีคู่ (สิทธิ์ผู้ชม) เปิดไม่ได้ · น้องที่ยังไม่มีคู่ถูกทักได้", async () => {
    const { world, a, b } = await house();
    const lonely = await joinJunior(world);
    await startPool(world.id);
    expectError(await open(b, world, lonely), 403, "AVATAR_CHAT_NOT_ALLOWED");
    expect((await openRoom(a, world, lonely)).canSend).toBe(true);
  });

  it("แยกจากห้องตัวจริงของสองคนเดียวกันเสมอ ไม่ว่าเปิดอันไหนก่อน", async () => {
    const { world, a, b, y } = await house();
    for (const [senior, dmFirst] of [[a, true], [b, false]]) {
      const before = dmFirst ? (await dm(senior, world, y)).body.room : null;
      const avatar = await openRoom(senior, world, y);
      const direct = before ?? (await dm(senior, world, y)).body.room;
      expect(avatar.id).not.toBe(direct.id);
      expect([avatar.type, direct.type]).toEqual(["AVATAR", "DIRECT"]);
      // น้องเปิดแชทตัวจริงกับพี่ ต้องได้ห้องตัวจริง ไม่ใช่ห้องอวตาร
      expect((await dm(y, world, senior)).body.room).toMatchObject({ id: direct.id, type: "DIRECT" });
      await sent(senior, avatar.id, "ในนามอวตาร");
      expect(await messages(y, direct.id)).toEqual([]);
    }
  });
});

describe("ซ่อนตัวจริงของพี่", () => {
  it("ก่อนเฉลยน้องไม่ได้ตัวจริงเลย · หลังเฉลยเห็น · ยกเลิกเฉลยซ่อนกลับเอง", async () => {
    const { world, a, y } = await house({ running: true });
    const real = await markReal(a);
    const { id } = await openRoom(a, world, y);
    const reply = await sent(a, id, "สวัสดี เดาซิว่าใคร");
    expect(reply.sender.as).toBe("AVATAR");
    const mine = await sent(y, id, "ใครคะ");
    assertHides(mine, a, real);

    const hidden = async () => {
      const payloads = await juniorPayloads(y, world, id);
      // ห้องคู่ของ y (กับพี่ b) อยู่ในรายการเดียวกันด้วย จึงเช็กรายการทั้งก้อนได้
      assertHides(payloads, a, real);
      const room = await getRoom(y, id);
      expect(room).toMatchObject({ type: "AVATAR", mySeat: "JUNIOR", pairingId: null, canWhisper: false, canSend: true });
      expect(room.counterpart).toEqual({
        as: "AVATAR",
        avatarName: a.member.avatarName,
        avatarKey: "fox",
        avatarUrl: null,
      });
      expect(room.revealedSenior).toBeUndefined();
      expect(room.grant).toBeUndefined();
      const [first, second] = await messages(y, id);
      expect(first).toMatchObject({ side: "SENIOR", isMine: false, sender: { as: "AVATAR" } });
      expect(first.realSender).toBeUndefined();
      expect(first.impersonatedBy).toBeUndefined();
      expect(second).toMatchObject({ side: "JUNIOR", isMine: true, sender: { as: "MEMBER", memberId: y.member.id } });
      const item = (await listRooms(y, world)).find((r) => r.id === id);
      expect(item.lastMessage.sender.as).toBe("MEMBER");
    };
    await hidden();

    await setTimes(world.id, -2, -1);
    const after = await getRoom(y, id);
    expect(after.revealedSenior).toMatchObject({ memberId: a.member.id, realName: real.realName });
    expect((await messages(y, id))[0].realSender).toMatchObject({ memberId: a.member.id });

    await startPool(world.id);
    await hidden();
  });

  it("คนอื่นในบ้านเข้าห้องอวตารไม่ได้ (404) รวมถึงผู้ดูแลและคู่ของแต่ละฝั่ง", async () => {
    const { world, a, b, x, y } = await house({ running: true });
    const { id } = await openRoom(a, world, y);
    for (const client of [world.admin, b, x]) {
      expectError(await client.get(`/api/rooms/${id}`), 404, "ROOM_NOT_FOUND");
      expectError(await client.get(`/api/rooms/${id}/messages`), 404, "ROOM_NOT_FOUND");
      expectError(await send(client, id, "แอบ"), 404, "ROOM_NOT_FOUND");
      expect((await listRooms(client, world)).map((r) => r.id)).not.toContain(id);
    }
  });

  it("ไม่มีกระซิบทั้งสองฝั่ง และคำตอบที่ปฏิเสธไม่บอกตัวจริง", async () => {
    const { world, a, y } = await house();
    const real = await markReal(a);
    const { id } = await openRoom(a, world, y);
    for (const client of [a, y]) {
      const res = await send(client, id, "จุ๊ๆ", { isWhisper: true });
      expectError(res, 403, "WHISPER_NOT_ALLOWED");
      assertHides(res.body, a, real);
    }
  });

  it("พี่ออกจากบ้าน: ฝั่งน้องหน้าตาเหมือนเดิมทุกอย่าง (เอาไปเทียบกับรายชื่อไม่ได้) อวตารไม่ถูกลบ", async () => {
    const { world, a, y } = await house(); // ก่อนเริ่ม และไม่เคยมีข้อความในห้องคู่
    const newcomer = await joinSenior(world); // พี่ที่ไม่มีคู่เลย: อวตารต้องอยู่ต่อเพราะมีห้องอวตาร
    const { id } = await openRoom(newcomer, world, y);
    const real = await markReal(newcomer);
    const before = await getRoom(y, id);

    expect((await newcomer.del(`/api/pools/${world.id}/members/me`)).status).toBeLessThan(300);

    expect(await getRoom(y, id)).toEqual(before);
    assertHides(await juniorPayloads(y, world, id), newcomer, real);
    await sent(y, id, "ยังอยู่ไหม");
    expectError(await newcomer.get(`/api/rooms/${id}`), 404, "ROOM_NOT_FOUND");
    const [row] = await sql("SELECT avatar_name AS avatarName FROM pool_members WHERE id = ?", [newcomer.member.id]);
    expect(row.avatarName).toBe(newcomer.member.avatarName);
  });

  it("พี่เหลือสิทธิ์ผู้ชม: พี่ส่งไม่ได้ (อ่านได้) แต่ฝั่งน้องไม่เปลี่ยน", async () => {
    const { world, a, y } = await house({ running: true });
    const { id } = await openRoom(a, world, y);
    await sent(a, id, "ก่อน");
    const before = await getRoom(y, id);
    await setRole(a, "OBSERVER");

    expect(await getRoom(a, id)).toMatchObject({ canSend: false, closed: true, blocked: "UNAVAILABLE" });
    expect(await messages(a, id)).toHaveLength(1);
    expectError(await send(a, id, "หลัง"), 409, "ROOM_CLOSED");
    expect(await getRoom(y, id)).toEqual(before);
    await sent(y, id, "ตอบ");
  });

  it("น้องถูกย้ายเป็นผู้ชมหรือออกจากบ้าน = อ่านได้อย่างเดียว", async () => {
    const { world, a, y } = await house();
    const { id } = await openRoom(a, world, y);
    await setRole(y, "OBSERVER");
    for (const client of [a, y]) {
      expect(await getRoom(client, id)).toMatchObject({ canSend: false, blocked: "UNAVAILABLE" });
      expectError(await send(client, id, "hi"), 409, "ROOM_CLOSED");
    }
    await sql("UPDATE pool_members SET role = 'JUNIOR', status = 'LEFT' WHERE id = ?", [y.member.id]);
    expect(await getRoom(a, id)).toMatchObject({ canSend: false, blocked: "UNAVAILABLE" });
    expectError(await y.get(`/api/rooms/${id}`), 404, "ROOM_NOT_FOUND");
  });

  it("ออกแล้วกลับเข้าด้วยรหัสอีกบทบาท: ใครเป็นพี่/น้องของห้องยังดูจากกุญแจห้อง", async () => {
    const { world, a, y } = await house();
    const { id } = await openRoom(a, world, y);
    await sent(a, id, "สวัสดี");
    const real = await markReal(a);
    expect((await y.del(`/api/pools/${world.id}/members/me`)).status).toBeLessThan(300);
    await join(world.id, world.codes.senior, y, { avatarName: "น้องกลายเป็นพี่", avatarKey: "fox" });
    const room = await getRoom(y, id);
    expect(room).toMatchObject({ mySeat: "JUNIOR", canSend: false });
    expect(room.counterpart.as).toBe("AVATAR");
    expect(room.revealedSenior).toBeUndefined();
    assertHides([room, await messages(y, id)], a, real);
  });
});

describe("เป็นคู่กันทีหลัง", () => {
  it("ห้องอวตารอ่านได้แต่ส่งไม่ได้ · คุยต่อในห้องคู่ · เลิกคู่แล้วส่งได้อีก", async () => {
    const { world, a, y } = await house();
    const { id } = await openRoom(a, world, y);
    await sent(a, id, "ก่อนเป็นคู่");
    const pairing = await pair(world, a, y);

    for (const client of [a, y]) {
      expect(await getRoom(client, id)).toMatchObject({
        type: "AVATAR",
        canSend: false,
        closed: true,
        blocked: "NOW_PAIRED",
      });
      expect(await messages(client, id)).toHaveLength(1);
      const res = await send(client, id, "หลังเป็นคู่");
      expectError(res, 409, "NOW_PAIRED");
      expect(res.body.error.message).toContain("ห้องพี่เทค");
    }
    expect(await openRoom(a, world, y, 200)).toMatchObject({ id: pairing.roomId, type: "PAIR", canSend: true });
    await sent(y, pairing.roomId, "เจอกันห้องใหม่");
    const rooms = await listRooms(y, world);
    expect(rooms.map((r) => [r.type, r.closed])).toEqual([["PAIR", false], ["AVATAR", true]]);

    expect((await world.admin.del(`/api/pools/${world.id}/pairings/${pairing.id}`)).status).toBe(204);
    expect(await getRoom(y, id)).toMatchObject({ canSend: true, closed: false });
    await sent(y, id, "กลับมาแล้ว");
  });
});

describe("แต้มจากข้อความ", () => {
  it("นับแบบแชทปกติ เพดานต่อวันเดิมรวมทุกห้อง · ก่อนเริ่มไม่นับ", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 2 });
    const [a] = world.seniors;
    const [x, y] = world.juniors;
    const { roomId } = await pair(world, a, x);
    await pair(world, world.admin, y);
    const { id } = await openRoom(a, world, y);
    await sent(a, id, "ก่อนเริ่ม");
    expect(await messageKarma(a)).toBe(0);

    await startPool(world.id);
    await sent(a, id, "นับ");
    await sent(y, id, "นับด้วย");
    expect([await messageKarma(a), await messageKarma(y)]).toEqual([1, 1]);

    for (let i = 0; i < 6; i++) await sent(a, id, `อวตาร ${i}`);
    for (let i = 0; i < 6; i++) await sent(a, roomId, `คู่ ${i}`);
    expect(await messageKarma(a)).toBe(10);
  });

  it("ไม่มีคนสวมรอยในห้องอวตาร: พี่ที่ได้สิทธิ์สวมรอยคู่ของน้องคนนั้นก็เข้าไม่ได้", async () => {
    const { world, a, b, y } = await house({ running: true }); // b คู่กับ y
    const { id } = await openRoom(a, world, y);
    const third = await signUp();
    await joinSenior(world, third);
    await pair(world, third, await joinJunior(world));
    const [theirs] = await sql("SELECT id FROM pairings WHERE senior_id = ?", [b.member.id]);
    const asked = await third.post(`/api/pools/${world.id}/grants`, { pairingId: theirs.id });
    expect(asked.status).toBe(201);
    expect((await b.post(`/api/grants/${asked.body.grant.id}/accept`)).status).toBe(200);
    // สิทธิ์ใช้ได้จริงกับห้องคู่ของ b แต่ไม่เปิดห้องอวตารของ a กับน้องคนเดียวกัน
    expect((await listRooms(third, world)).filter((r) => r.mySeat === "IMPERSONATOR")).toHaveLength(1);
    expectError(await third.get(`/api/rooms/${id}`), 404, "ROOM_NOT_FOUND");
    expectError(await send(third, id, "สวม"), 404, "ROOM_NOT_FOUND");
    const rows = await sql("SELECT grant_id AS grantId FROM messages WHERE room_id = ?", [id]);
    expect(rows.every((r) => r.grantId === null)).toBe(true);
  });
});
