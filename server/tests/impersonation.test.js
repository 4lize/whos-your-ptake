// สวมรอย: ขอ / อนุญาต / หมดอายุ / สิ่งที่คนสวมรอยและน้องเห็น
import { describe, it, expect, afterAll } from "vitest";
import { grantListResponseSchema, grantResponseSchema } from "../../web/lib/contracts/grants";
import { messagesResponseSchema, roomResponseSchema } from "../../web/lib/contracts/rooms";
import { close, sql } from "./helpers/api.js";
import { expectError, makeWorld, pair, startPool, pairUpIdle } from "./helpers/world.js";

afterAll(close);

const HOUR = 3_600_000;
const ago = (hours) => new Date(Date.now() - hours * HOUR);

// เจ้าของคู่ = owner, คนขอสวมรอย = friend (กับ other อีกคน)
async function scene({ start = true } = {}) {
  const world = await makeWorld({ seniors: 3, juniors: 1 });
  const [owner, friend, other] = world.seniors;
  const [junior] = world.juniors;
  const pairing = await pair(world, owner, junior);
  await pairUpIdle(world, friend, other);
  if (start) await startPool(world.id);
  return { world, owner, friend, other, junior, pairingId: pairing.id, roomId: pairing.roomId };
}

const ask = (s, client = s.friend) => client.post(`/api/pools/${s.world.id}/grants`, { pairingId: s.pairingId });
const act = (client, grantId, action) => client.post(`/api/grants/${grantId}/${action}`);
const send = (client, roomId, body, extra) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const messages = async (client, roomId) =>
  messagesResponseSchema.parse((await client.get(`/api/rooms/${roomId}/messages`)).body).messages;
const karma = async (client, type) =>
  (await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = ?", [client.member.id, type]))[0].n;

// ขอ + อนุญาต → ได้ grant ที่ใช้งานอยู่
async function activeGrant(s, client = s.friend) {
  const asked = grantResponseSchema.parse((await ask(s, client)).body).grant;
  const res = await act(s.owner, asked.id, "accept");
  expect(res.status).toBe(200);
  return grantResponseSchema.parse(res.body).grant;
}

describe("ขอสวมรอย", () => {
  it("กติกาการขอ", async () => {
    const s = await scene({ start: false });
    expectError(await ask(s), 409, "NOT_RUNNING");
    await startPool(s.world.id);
    expectError(await ask(s, s.junior), 403, "SENIOR_ONLY");
    expectError(await ask(s, s.owner), 400, "OWN_PAIRING");
    expectError(await s.friend.post(`/api/pools/${s.world.id}/grants`, { pairingId: 999999 }), 404, "PAIRING_NOT_FOUND");

    const res = await ask(s);
    expect(res.status).toBe(201);
    const { grant } = grantResponseSchema.parse(res.body);
    expect(grant).toMatchObject({ myPart: "IMPERSONATOR", status: "PENDING", roomId: null, expiresAt: null });
    expectError(await ask(s), 409, "GRANT_ALREADY_PENDING");

    // คำขอค้างเกิน 48 ชม. = หมดอายุ ขอใหม่ได้
    await sql("UPDATE impersonation_grants SET requested_at = ? WHERE id = ?", [ago(49), grant.id]);
    expectError(await act(s.owner, grant.id, "accept"), 409, "GRANT_NOT_PENDING");
    expect((await ask(s)).status).toBe(201);
    const list = grantListResponseSchema.parse((await s.owner.get(`/api/pools/${s.world.id}/grants?as=granter`)).body);
    // ใหม่ → เก่า · คำขอที่หมดอายุถูกเก็บกวาดตอนขอใหม่
    expect(list.grants.map((g) => [g.status, g.endReason])).toEqual([["PENDING", null], ["ENDED", "EXPIRED"]]);
    expect((await s.owner.get(`/api/pools/${s.world.id}/grants?as=impersonator`)).body.grants).toEqual([]);
    expectError(await s.junior.get(`/api/pools/${s.world.id}/grants`), 403, "SENIOR_ONLY");
  });

  it("กดขอพร้อมกันสองครั้ง → คำขอเดียว", async () => {
    const s = await scene();
    const results = await Promise.all([ask(s), ask(s)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it("ตอบได้เฉพาะพี่เจ้าของ · คนไม่เกี่ยว = 404 · ปฏิเสธแล้วตอบซ้ำไม่ได้", async () => {
    const s = await scene();
    const { grant } = (await ask(s)).body;
    expectError(await act(s.friend, grant.id, "accept"), 403, "GRANTER_ONLY");
    for (const client of [s.other, s.junior]) {
      expectError(await act(client, grant.id, "accept"), 404, "GRANT_NOT_FOUND");
      expectError(await act(client, grant.id, "end"), 404, "GRANT_NOT_FOUND");
    }
    expect((await act(s.owner, grant.id, "decline")).body.grant.status).toBe("DECLINED");
    expectError(await act(s.owner, grant.id, "accept"), 409, "GRANT_NOT_PENDING");
    expectError(await act(s.friend, grant.id, "end"), 409, "GRANT_ENDED");
  });

  it("อนุญาตสองคนพร้อมกัน → ได้คนเดียว อีกคน 409", async () => {
    const s = await scene();
    const first = (await ask(s)).body.grant;
    const second = (await ask(s, s.other)).body.grant;
    const results = await Promise.all([act(s.owner, first.id, "accept"), act(s.owner, second.id, "accept")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe("IMPERSONATOR_ALREADY_ACTIVE");
  });
});

describe("ระหว่างสวมรอย", () => {
  it("คนสวมรอยไม่เคยได้รับกระซิบ และส่งกระซิบไม่ได้", async () => {
    const s = await scene();
    await send(s.junior, s.roomId, "ความลับของน้อง", { isWhisper: true });
    await send(s.junior, s.roomId, "พูดปกติ");
    const grant = await activeGrant(s);
    expect(grant.status).toBe("ACTIVE");
    await send(s.owner, s.roomId, "ความลับของพี่", { isWhisper: true });

    const raw = JSON.stringify([
      (await s.friend.get(`/api/rooms/${s.roomId}/messages`)).body,
      (await s.friend.get(`/api/rooms/${s.roomId}/messages?after=0`)).body,
      (await s.friend.get(`/api/pools/${s.world.id}/rooms`)).body,
    ]);
    expect(raw).toContain("พูดปกติ");
    expect(raw).not.toContain("ความลับ");
    expect(await messages(s.owner, s.roomId)).toHaveLength(3);

    expectError(await send(s.friend, s.roomId, "x", { isWhisper: true }), 403, "WHISPER_NOT_ALLOWED");
    const room = roomResponseSchema.parse((await s.friend.get(`/api/rooms/${s.roomId}`)).body).room;
    expect(room).toMatchObject({ mySeat: "IMPERSONATOR", canWhisper: false, canSend: true });
    expect(room.grant).not.toHaveProperty("impersonator");
    expect((await s.owner.get(`/api/rooms/${s.roomId}`)).body.room.grant.impersonator.memberId).toBe(s.friend.member.id);
  });

  it("น้องไม่เห็นว่าใครสวมรอยก่อนเฉลย · พี่เจ้าของเห็น · หลังเฉลยน้องเห็นและสิทธิ์จบ", async () => {
    const s = await scene();
    const grant = await activeGrant(s);
    const sent = await send(s.friend, s.roomId, "พี่เองจ้า");
    expect(sent.status).toBe(201);

    const raw = JSON.stringify([
      (await s.junior.get(`/api/rooms/${s.roomId}`)).body,
      (await s.junior.get(`/api/rooms/${s.roomId}/messages`)).body.messages,
      (await s.junior.get(`/api/pools/${s.world.id}/rooms`)).body,
    ]);
    for (const secret of ["impersonatedBy", "realSender", "grant", s.friend.user.realName, s.owner.user.realName]) {
      expect(raw).not.toContain(secret);
    }
    const [asOwner] = await messages(s.owner, s.roomId);
    expect(asOwner.impersonatedBy.memberId).toBe(s.friend.member.id);
    expect(asOwner.sender).toMatchObject({ as: "AVATAR", avatarName: s.owner.member.avatarName });

    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), s.world.id]);
    const [asJunior] = await messages(s.junior, s.roomId);
    expect(asJunior.impersonatedBy.memberId).toBe(s.friend.member.id);
    expect(asJunior.realSender.memberId).toBe(s.friend.member.id);
    expectError(await send(s.friend, s.roomId, "ยังได้ไหม"), 403, "GRANT_EXPIRED");
    expectError(await s.friend.get(`/api/rooms/${s.roomId}`), 404, "ROOM_NOT_FOUND");
    const list = await s.owner.get(`/api/pools/${s.world.id}/grants`);
    expect(list.body.grants.find((g) => g.id === grant.id)).toMatchObject({ status: "ENDED_BY_REVEAL", endReason: "REVEAL" });
  });

  it("ครบ 24 ชม. → ใช้ไม่ได้ และคนอื่นสวมต่อได้", async () => {
    const s = await scene();
    const grant = await activeGrant(s);
    expect(new Date(grant.expiresAt) - new Date(grant.acceptedAt)).toBe(24 * HOUR);
    await sql("UPDATE impersonation_grants SET expires_at = ? WHERE id = ?", [ago(0.001), grant.id]);
    expectError(await send(s.friend, s.roomId, "x"), 403, "GRANT_EXPIRED");
    expectError(await s.friend.get(`/api/rooms/${s.roomId}/messages`), 404, "ROOM_NOT_FOUND");
    const listed = (await s.friend.get(`/api/pools/${s.world.id}/rooms`)).body.rooms.map((r) => r.id);
    expect(listed).not.toContain(s.roomId);
    expectError(await act(s.owner, grant.id, "end"), 409, "GRANT_ENDED");
    expect((await activeGrant(s, s.other)).status).toBe("ACTIVE");
  });

  it("พี่เจ้าของยกเลิกได้ทันที (REVOKED) · คนสวมรอยหยุดเองได้ (STOPPED)", async () => {
    const s = await scene();
    const grant = await activeGrant(s);
    expectError(await ask(s), 409, "GRANT_ALREADY_ACTIVE");
    expect((await act(s.owner, grant.id, "end")).body.grant).toMatchObject({ status: "ENDED", endReason: "REVOKED" });
    expectError(await send(s.friend, s.roomId, "x"), 403, "GRANT_EXPIRED");

    const again = await activeGrant(s);
    expect((await act(s.friend, again.id, "end")).body.grant).toMatchObject({ endReason: "STOPPED", roomId: null });
  });

  it("ย้ายคู่ → สิทธิ์จบ (PAIR_CHANGED)", async () => {
    const s = await scene();
    const grant = await activeGrant(s);
    await pair(s.world, s.other, s.junior);
    expectError(await send(s.friend, s.roomId, "x"), 403, "GRANT_EXPIRED");
    const [row] = await sql("SELECT end_reason AS reason FROM impersonation_grants WHERE id = ?", [grant.id]);
    expect(row.reason).toBe("PAIR_CHANGED");
  });

  it("ใช้ครั้งแรก → คนสวมรอยกับพี่เจ้าของได้แต้มคนละครั้งเดียว", async () => {
    const s = await scene();
    await activeGrant(s);
    expect(await karma(s.friend, "IMPERSONATOR")).toBe(0);
    await Promise.all([send(s.friend, s.roomId, "หนึ่ง"), send(s.friend, s.roomId, "สอง")]);
    expect(await karma(s.friend, "IMPERSONATOR")).toBe(1);
    expect(await karma(s.owner, "GRANTER")).toBe(1);
    expect(await karma(s.friend, "MESSAGE")).toBe(2);
  });
});
