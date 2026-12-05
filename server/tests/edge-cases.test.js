// กรณีขอบที่พอร์ตมาจากเทสต์ของ backend เดิม (web/tests/*) — ล็อกพฤติกรรมให้เหมือนเดิม
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, inHours, join, joinSenior, makeWorld, pair, setTimes, startPool, pairUpIdle } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const leave = (client, world) => client.del(`/api/pools/${world.id}/members/me`);
const send = (client, roomId, body) => client.post(`/api/rooms/${roomId}/messages`, { body });
const dm = async (client, world, target) =>
  (await client.post(`/api/pools/${world.id}/dm`, { targetMemberId: target.member.id })).body.room;
const normalPost = async (client, world) =>
  (await client.post(`/api/pools/${world.id}/posts`, { kind: "NORMAL", body: "โพสต์" })).body.post;
const count = async (query, params) => Number((await sql(query, params))[0].n);
const karmaCount = (client) => count("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ?", [client.member.id]);

// บ้านที่เริ่มแล้ว: ผู้ดูแลเป็นพี่ของน้อง 1 คน · มีพี่อีกคน (friend) ที่ยังว่าง
async function playing() {
  const world = await makeWorld({ seniors: 1, juniors: 1 });
  const pairing = await pair(world, world.admin, world.juniors[0]);
  await pairUpIdle(world, world.seniors[0]);
  await startPool(world.id);
  return { world, pairing, junior: world.juniors[0], friend: world.seniors[0] };
}

async function activeGrant({ world, pairing, friend }) {
  const asked = await friend.post(`/api/pools/${world.id}/grants`, { pairingId: pairing.id });
  expect(asked.status).toBe(201);
  const accepted = await world.admin.post(`/api/grants/${asked.body.grant.id}/accept`);
  expect(accepted.status).toBe(200);
  return asked.body.grant.id;
}

describe("ออกจากบ้าน: ผลข้างเคียง", () => {
  it("โพสต์ ข้อความ คะแนน ยังอยู่", async () => {
    const { world, friend, junior } = await playing();
    await normalPost(friend, world);
    const room = await dm(friend, world, world.admin);
    expect((await send(friend, room.id, "ฝากไว้")).status).toBe(201);
    const karmaBefore = await karmaCount(friend);
    expect(karmaBefore).toBeGreaterThan(0);

    expect((await leave(friend, world)).status).toBe(200);
    expect(await count("SELECT COUNT(*) AS n FROM posts WHERE author_id = ?", [friend.member.id])).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM messages WHERE sender_id = ?", [friend.member.id])).toBe(1);
    expect(await karmaCount(friend)).toBe(karmaBefore);
    expect((await junior.get(`/api/pools/${world.id}/posts`)).body.posts).toHaveLength(1);
  });

  it("สิทธิ์สวมรอยที่ขอไว้จบ (STOPPED) และภารกิจที่เปิดไว้ถูกยกเลิก", async () => {
    const s = await playing();
    const grantId = await activeGrant(s);
    const made = await s.friend.post(`/api/pools/${s.world.id}/posts`, {
      kind: "MISSION",
      body: "ช่วยหน่อย",
      mission: { title: "งาน", tag: "OTHER" },
    });
    expect(made.status).toBe(201);

    expect((await leave(s.friend, s.world)).status).toBe(200);
    const [grant] = await sql(
      "SELECT status, end_reason AS reason, active_pairing_id AS slot FROM impersonation_grants WHERE id = ?",
      [grantId],
    );
    expect(grant).toEqual({ status: "ENDED", reason: "STOPPED", slot: null });
    const [mission] = await sql("SELECT status, cancelled_by_id AS byId FROM missions WHERE id = ?", [
      made.body.post.mission.id,
    ]);
    expect(mission).toEqual({ status: "CANCELLED", byId: s.friend.member.id });
  });

  it("พี่ที่กลับมาต้องตั้งอวตารใหม่ (ก่อนเริ่ม) · อดีตผู้ดูแลกลับมาเป็นสมาชิกธรรมดา", async () => {
    const world = await makeWorld();
    const other = world.seniors[0];
    await world.admin.patch(`/api/pools/${world.id}/members/${other.member.id}`, { isAdmin: true });
    const oldId = world.admin.member.id;
    expect((await leave(world.admin, world)).status).toBe(200);

    expectError(await world.admin.post("/api/pools/join", { code: world.codes.senior }), 400, "AVATAR_REQUIRED");
    await join(world.id, world.codes.senior, world.admin, { avatarName: "กลับมา", avatarKey: "cat" });
    expect(world.admin.member).toMatchObject({ id: oldId, role: "SENIOR", isAdmin: false, avatarName: "กลับมา" });
  });
});

describe("ห้องตัวจริง (DIRECT)", () => {
  it("สิทธิ์สวมรอยไม่เปิดห้องตัวจริง", async () => {
    const s = await playing();
    const room = await dm(s.junior, s.world, s.world.admin); // น้องทักพี่ของตัวเองด้วยชื่อจริง
    await activeGrant(s);
    expectError(await s.friend.get(`/api/rooms/${room.id}`), 404, "ROOM_NOT_FOUND");
    expectError(await s.friend.get(`/api/rooms/${room.id}/messages`), 404, "ROOM_NOT_FOUND");
    expectError(await send(s.friend, room.id, "แอบ"), 404, "ROOM_NOT_FOUND");
  });

  it("อีกฝ่ายออกจากบ้าน → ห้องหาย (404) · กลับเข้ามา ห้องกลับมาพร้อมประวัติ", async () => {
    const { world, friend } = await playing();
    const room = await dm(friend, world, world.admin);
    await send(friend, room.id, "สวัสดี");
    await leave(friend, world);
    expectError(await world.admin.get(`/api/rooms/${room.id}`), 404, "ROOM_NOT_FOUND");
    const list = (await world.admin.get(`/api/pools/${world.id}/rooms`)).body.rooms;
    expect(list.map((r) => r.id)).not.toContain(room.id);

    await join(world.id, world.codes.senior, friend, { avatarName: "คืนรัง", avatarKey: "cat" });
    const history = await world.admin.get(`/api/rooms/${room.id}/messages`);
    expect(history.body.messages.map((m) => m.body)).toEqual(["สวัสดี"]);
  });

  it("แต้มข้อความใน DIRECT ใช้เพดานรายวันเดียวกับห้องคู่", async () => {
    const { world, pairing, friend } = await playing();
    for (let i = 0; i < 10; i++) await send(world.admin, pairing.roomId, `คู่ ${i}`);
    const before = await karmaCount(world.admin);
    const room = await dm(world.admin, world, friend);
    expect((await send(world.admin, room.id, "เกินเพดาน")).status).toBe(201);
    expect(await karmaCount(world.admin)).toBe(before);
  });

  it("ข้อความชื่อจริงของน้องไม่โผล่ในห้องอวตาร", async () => {
    const { world, pairing, junior } = await playing();
    const room = await dm(junior, world, world.admin);
    await send(junior, room.id, "เรื่องส่วนตัว");
    const avatarRoom = await world.admin.get(`/api/rooms/${pairing.roomId}/messages`);
    expect(avatarRoom.body.messages).toEqual([]);
  });
});

describe("คำใบ้", () => {
  const hint = (client, pairingId, body) => client.put(`/api/pairings/${pairingId}/hints/1`, { body });
  const read = async (client, world) => JSON.stringify((await client.get(`/api/pools/${world.id}/hints`)).body);

  it("ย้ายคู่แล้วน้องอ่านคำใบ้ของพี่คนใหม่ · พี่เห็นเฉพาะคำใบ้ที่ตัวเองเขียน", async () => {
    const { world, pairing, junior, friend } = await playing();
    expect((await hint(world.admin, pairing.id, "คำใบ้ของพี่เก่า")).status).toBeLessThan(300);
    expect((await world.admin.del(`/api/pools/${world.id}/pairings/${pairing.id}`)).status).toBe(204);
    const next = await pair(world, friend, junior);
    expect((await hint(friend, next.id, "คำใบ้ของพี่ใหม่")).status).toBeLessThan(300);

    const mine = await read(friend, world);
    expect(mine).toContain("คำใบ้ของพี่ใหม่");
    expect(mine).not.toContain("คำใบ้ของพี่เก่า");

    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]); // เฉลย = ปลดล็อกทุกระดับ
    const juniors = await read(junior, world);
    expect(juniors).toContain("คำใบ้ของพี่ใหม่");
    expect(juniors).not.toContain("คำใบ้ของพี่เก่า");
  });
});

describe("ไลก์", () => {
  const like = (client, post) => client.post(`/api/posts/${post.id}/like`);

  it("ไม่ได้แต้ม · ผู้สังเกตการณ์ไลก์โพสต์ธรรมดาได้ ทั้งก่อนเริ่มและหลังเฉลย · คนที่ออกแล้ว 404", async () => {
    const world = await makeWorld();
    const watcher = await join(world.id, world.codes.junior, await signUp());
    await sql("UPDATE pool_members SET role = 'OBSERVER' WHERE id = ?", [watcher.member.id]);
    const post = await normalPost(world.admin, world);
    const before = await count("SELECT COUNT(*) AS n FROM karma_events WHERE pool_id = ?", [world.id]);
    expect((await like(watcher, post)).status).toBeLessThan(300);
    await setTimes(world.id, -48, -1);
    expect((await like(world.juniors[0], post)).status).toBeLessThan(300);
    expect(await count("SELECT COUNT(*) AS n FROM karma_events WHERE pool_id = ?", [world.id])).toBe(before);

    await leave(world.juniors[0], world);
    expectError(await like(world.juniors[0], post), 404, "POST_NOT_FOUND");
  });

  it("บทบาทที่ใช้คือบทบาทในบ้านของโพสต์ ไม่ใช่บ้านอื่น", async () => {
    const world = await makeWorld();
    const elsewhere = await makeWorld();
    const user = await joinSenior(elsewhere); // พี่ในบ้านอื่น
    await join(world.id, world.codes.junior, user); // แต่เป็นน้องในบ้านนี้
    await pairUpIdle(world, world.seniors[0]);
    await startPool(world.id); // ภารกิจลงได้เมื่อกิจกรรมเริ่ม
    const made = await world.seniors[0].post(`/api/pools/${world.id}/posts`, {
      kind: "MISSION",
      body: "ลับ",
      mission: { title: "งานลับ", tag: "OTHER" },
    });
    expect(made.status).toBe(201);
    expectError(await like(user, made.body.post), 404, "POST_NOT_FOUND");
  });
});

describe("กดพร้อมกัน และเรื่องเวลา", () => {
  it("เข้าบ้านพร้อมกันด้วยชื่ออวตารเดียวกัน: 201 หนึ่ง 409 หนึ่ง", async () => {
    const world = await makeWorld();
    const users = [await signUp(), await signUp()];
    const results = await Promise.all(
      users.map((u) => u.post("/api/pools/join", { code: world.codes.senior, avatarName: "ชนกัน", avatarKey: "fox" })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe("AVATAR_NAME_TAKEN");
    expect(await count("SELECT COUNT(*) AS n FROM pool_members WHERE pool_id = ? AND avatar_name = 'ชนกัน'", [world.id])).toBe(1);
  });

  it("ยกเลิกเฉลยพร้อมกัน: สำเร็จครั้งเดียว อีกครั้ง 409 NOT_REVEALED", async () => {
    const { world } = await playing();
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    const endAt = inHours(48);
    const call = () => world.admin.post(`/api/pools/${world.id}/unreveal`, { endAt });
    const results = await Promise.all([call(), call()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(results.find((r) => r.status === 409).body.error.code).toBe("NOT_REVEALED");
  });

  it("ข้อมูลเก่ามี revealed_at และเลยวันจบด้วย: ยกเลิกครั้งเดียวด้วย endAt ใหม่ ล้างทั้งสองอย่าง", async () => {
    const { world } = await playing();
    await setTimes(world.id, -48, -1);
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    const res = await world.admin.post(`/api/pools/${world.id}/unreveal`, { endAt: inHours(48) });
    expect(res.status).toBe(200);
    expect(res.body.pool).toMatchObject({ phase: "RUNNING", revealedAt: null });
  });

  it("เลื่อนวันเริ่มไปอดีต = บ้านเริ่มเลย", async () => {
    const world = await makeWorld();
    const res = await world.admin.patch(`/api/pools/${world.id}`, { startAt: inHours(-1) });
    expect(res.status).toBe(200);
    expect(res.body.pool.phase).toBe("RUNNING");
  });
});
