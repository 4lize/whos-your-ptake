// กติกาใหม่ (เจ้าของ 2026-12-04): ออกจากบ้านได้ตลอด ยกเว้นผู้ดูแลคนสุดท้าย · กลับเข้าด้วยรหัสบทบาทไหนก็ได้
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, pair, startPool, pairUpIdle } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const leave = (client, world) => client.del(at(world, "/members/me"));
const send = (client, roomId, body) => client.post(`/api/rooms/${roomId}/messages`, { body });
const read = async (client, roomId) => (await client.get(`/api/rooms/${roomId}/messages`)).body.messages;
const reveal = (world) => sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
const rejoin = (client, code, extra = {}) => client.post("/api/pools/join", { code, ...extra });
const memberRow = async (client) =>
  (await sql(
    "SELECT status, role, is_admin AS isAdmin, avatar_name AS avatarName, avatar_key AS avatarKey FROM pool_members WHERE id = ?",
    [client.member.id],
  ))[0];
const pairRow = async (id) =>
  (await sql("SELECT ended_at AS endedAt, active_junior_id AS slot FROM pairings WHERE id = ?", [id]))[0];

// กำลังเล่น: พี่เจ้าของคู่ (owner) · เพื่อนพี่ (friend) · น้อง 1 คน
async function playing() {
  const world = await makeWorld({ seniors: 2, juniors: 1 });
  const [owner, friend] = world.seniors;
  const [junior] = world.juniors;
  const pairing = await pair(world, owner, junior);
  await pairUpIdle(world, friend);
  await startPool(world.id);
  await send(owner, pairing.roomId, "จากพี่");
  return { world, owner, friend, junior, pairing, avatar: owner.member.avatarName };
}

describe("ออกระหว่างเล่นทั้งที่มีคู่", () => {
  it("พี่ออก: คู่จบ ห้องเป็นอ่านอย่างเดียวและยังเห็นอวตาร สิทธิ์สวมรอยจบ จับคู่ใหม่ได้", async () => {
    const s = await playing();
    const { grant } = (await s.friend.post(at(s.world, "/grants"), { pairingId: s.pairing.id })).body;
    await s.owner.post(`/api/grants/${grant.id}/accept`);

    expect((await leave(s.owner, s.world)).body).toEqual({ ok: true });

    const ended = await pairRow(s.pairing.id);
    expect(ended.slot).toBeNull();
    expect(ended.endedAt).not.toBeNull();
    const [message] = await read(s.junior, s.pairing.roomId);
    expect(message.sender).toMatchObject({ as: "AVATAR", avatarName: s.avatar, avatarKey: "fox" });
    const { room } = (await s.junior.get(`/api/rooms/${s.pairing.roomId}`)).body;
    expect(room).toMatchObject({ closed: true, canSend: false, counterpart: { avatarName: s.avatar } });
    expectError(await send(s.junior, s.pairing.roomId, "ยังอยู่ไหม"), 409, "ROOM_CLOSED");
    expectError(await s.owner.get(`/api/rooms/${s.pairing.roomId}`), 404, "ROOM_NOT_FOUND");

    expectError(await send(s.friend, s.pairing.roomId, "x"), 403, "GRANT_EXPIRED");
    expectError(await s.friend.get(`/api/rooms/${s.pairing.roomId}`), 404, "ROOM_NOT_FOUND");
    const [row] = await sql("SELECT status, end_reason AS reason FROM impersonation_grants WHERE id = ?", [grant.id]);
    expect(row).toEqual({ status: "ENDED", reason: "PAIR_CHANGED" });

    // อวตารยังติดแถวเดิม และชื่อยังถูกจอง
    expect(await memberRow(s.owner)).toMatchObject({ status: "LEFT", avatarName: s.avatar, avatarKey: "fox" });
    const taker = await rejoin(await signUp(), s.world.codes.senior, { avatarName: s.avatar, avatarKey: "cat" });
    expectError(taker, 409, "AVATAR_NAME_TAKEN");
    expect((await pair(s.world, s.friend, s.junior)).roomId).not.toBe(s.pairing.roomId);
  });

  it("น้องออก: พี่ยังอ่านห้องเก่าได้แต่ส่งไม่ได้ · แต้มของน้องยังอยู่", async () => {
    const s = await playing();
    await send(s.junior, s.pairing.roomId, "จากน้อง");
    expect((await leave(s.junior, s.world)).status).toBe(200);
    expect((await pairRow(s.pairing.id)).slot).toBeNull();
    expect(await read(s.owner, s.pairing.roomId)).toHaveLength(2);
    expectError(await send(s.owner, s.pairing.roomId, "x"), 409, "ROOM_CLOSED");
    const [karma] = await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ?", [s.junior.member.id]);
    expect(karma.n).toBe(1);
  });

  it("ผู้ดูแลที่มีคู่ออกได้ถ้ายังมีผู้ดูแลคนอื่น · คนสุดท้าย 409 LAST_ADMIN และคู่ยังอยู่", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const pairing = await pair(world, world.admin, world.juniors[0]);
    await startPool(world.id);
    expectError(await leave(world.admin, world), 409, "LAST_ADMIN");
    expect((await pairRow(pairing.id)).slot).toBe(world.juniors[0].member.id);
    await world.admin.patch(at(world, `/members/${senior.member.id}`), { isAdmin: true });
    expect((await leave(world.admin, world)).status).toBe(200);
  });
});

describe("วันเฉลยกับคนที่ออกไป", () => {
  it("ออกก่อนเฉลย: น้องคนนั้นไม่มีผลถูก/ผิด และคู่ไม่อยู่ในผลเฉลย", async () => {
    const s = await playing();
    await s.junior.put(at(s.world, "/guess"), { seniorId: s.owner.member.id });
    await leave(s.owner, s.world);
    await new Promise((resolve) => setTimeout(resolve, 5)); // จบคู่กับเฉลยต้องคนละมิลลิวินาที
    await reveal(s.world);
    expect((await s.junior.get(at(s.world, "/guess"))).body.correct).toBeNull();
    const pairs = (await s.junior.get(at(s.world, "/reveal"))).body.pairs;
    expect(pairs.map((p) => p.pairingId)).not.toContain(s.pairing.id);
  });

  it("ออกหลังเฉลยได้ · ผลเฉลยไม่เปลี่ยน (คู่ ณ วันเฉลย + อวตาร + คำทายถูก)", async () => {
    const s = await playing();
    await s.junior.put(at(s.world, "/guess"), { seniorId: s.owner.member.id });
    await reveal(s.world);
    const before = (await s.friend.get(at(s.world, "/reveal"))).body.pairs;

    expect((await leave(s.owner, s.world)).status).toBe(200);
    const after = (await s.friend.get(at(s.world, "/reveal"))).body.pairs;
    expect(after).toEqual(before);
    expect(after[0]).toMatchObject({ senior: { avatarName: s.avatar }, guess: { correct: true } });
    expect((await s.junior.get(at(s.world, "/guess"))).body.correct).toBe(true);
  });
});

describe("กลับเข้าบ้าน", () => {
  it("รหัสพี่ไม่ส่งอวตาร = ใช้อันเดิม · กลับมาแบบไม่มีคู่และไม่ใช่ผู้ดูแล", async () => {
    const s = await playing();
    await s.world.admin.patch(at(s.world, `/members/${s.owner.member.id}`), { isAdmin: true });
    await leave(s.owner, s.world);
    const res = await rejoin(s.owner, s.world.codes.senior);
    expect(res.status).toBe(201);
    expect(res.body.member).toMatchObject({
      id: s.owner.member.id,
      role: "SENIOR",
      isAdmin: false,
      avatarName: s.avatar,
      avatarKey: "fox",
    });
    expect(res.body.needsAvatar).toBe(false);
    expect((await pairRow(s.pairing.id)).slot).toBeNull();
  });

  it("รหัสพี่พร้อมช่องใหม่ = เปลี่ยนทับ (ส่งช่องเดียวก็ได้) · ชื่อชนของคนอื่น/ตรงชื่อจริง → 409", async () => {
    const s = await playing();
    await leave(s.owner, s.world);
    const code = s.world.codes.senior;
    expectError(await rejoin(s.owner, code, { avatarName: s.friend.member.avatarName }), 409, "AVATAR_NAME_TAKEN");
    expectError(await rejoin(s.owner, code, { avatarName: s.owner.user.nickname }), 409, "AVATAR_NAME_REVEALS");
    const res = await rejoin(s.owner, code, { avatarKey: "owl" });
    expect(res.body.member).toMatchObject({ avatarName: s.avatar, avatarKey: "owl" });
    await leave(s.owner, s.world);
    const renamed = await rejoin(s.owner, code, { avatarName: "ชื่อใหม่เอี่ยม" });
    expect(renamed.body.member).toMatchObject({ avatarName: "ชื่อใหม่เอี่ยม", avatarKey: "owl" });
  });

  it("พี่กลับมาเป็นน้อง = ล้างอวตาร · น้องกลับมาเป็นพี่ยังไม่มีอวตารเดิม · ห้องเก่ายังอ่านได้", async () => {
    const s = await playing();
    await leave(s.owner, s.world);
    const asJunior = await rejoin(s.owner, s.world.codes.junior);
    expect(asJunior.body.member).toMatchObject({ id: s.owner.member.id, role: "JUNIOR", avatarName: null });
    expect(await read(s.owner, s.pairing.roomId)).toHaveLength(1);

    await leave(s.junior, s.world);
    expectError(await rejoin(s.junior, s.world.codes.senior, { askAvatar: true }), 400, "AVATAR_REQUIRED");
    expectError(await rejoin(s.junior, s.world.codes.senior, { askAvatar: true, avatarKey: "cat" }), 400, "AVATAR_REQUIRED");
    await join(s.world.id, s.world.codes.senior, s.junior, { avatarName: "น้องกลายเป็นพี่", avatarKey: "cat" });
    expect(s.junior.member.role).toBe("SENIOR");
    expect(await read(s.junior, s.pairing.roomId)).toHaveLength(1);
    expectError(await send(s.junior, s.pairing.roomId, "x"), 409, "ROOM_CLOSED");
  });
});
