// เจ้าของ 2026-12-05: กล่อง "ยังไม่จับคู่" ↔ "ผู้สังเกตการณ์" ย้ายเองได้ · ผู้ดูแลลากคนเข้ากล่องหรือเตะออกจากบ้าน
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { breakAvatarFill, expectError, join, makeWorld, pair, startPool } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const moveMe = (client, world, to, extra = {}) => client.post(at(world, "/members/me/move"), { to, ...extra });
const move = (world, target, to, by = world.admin) => by.post(at(world, `/members/${target.member.id}/move`), { to });
const kick = (world, target, by = world.admin) => by.del(at(world, `/members/${target.member.id}`));
const leave = (client, world) => client.del(at(world, "/members/me"));
const send = (client, roomId, body = "ข้อความ", extra = {}) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const myRooms = async (client, world) => (await client.get(at(world, "/rooms"))).body.rooms;
const table = async (world) => (await world.admin.get(at(world, "/pairings"))).body;
const ids = (list) => list.map((m) => m.id);
const me = async (client, world) => (await client.get(at(world))).body;
const memberRow = async (client) =>
  (
    await sql(
      `SELECT status, role, is_admin AS isAdmin, avatar_name AS avatarName, kicked_at AS kickedAt
         FROM pool_members WHERE id = ?`,
      [client.member.id],
    )
  )[0];
const pairRows = (id) => sql("SELECT ended_at AS endedAt, active_junior_id AS slot FROM pairings WHERE id = ?", [id]);
const grantRow = async (id) =>
  (await sql("SELECT status, end_reason AS reason FROM impersonation_grants WHERE id = ?", [id]))[0];
const karmaCount = async (client) =>
  (await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ?", [client.member.id]))[0].n;
const reveal = (world) => sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
const post = (client, world, extra = {}) => client.post(at(world, "/posts"), { kind: "NORMAL", body: "สวัสดี", ...extra });
const missionPost = (client, world) => post(client, world, { kind: "MISSION", mission: { title: "ส่งขนม", tag: "DELIVERY" } });
const dm = (client, world, target) => client.post(at(world, "/dm"), { targetMemberId: target.member.id });

describe("ย้ายตัวเอง", () => {
  it("พี่ไปผู้สังเกตการณ์แล้วกลับมา ได้บทบาทและอวตารเดิม", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const avatar = senior.member.avatarName;

    const out = await moveMe(senior, world, "OBSERVER");
    expect(out.status).toBe(200);
    expect(out.body.member).toMatchObject({
      id: senior.member.id,
      role: "OBSERVER",
      baseRole: "SENIOR",
      effectiveRole: "OBSERVER",
      isPaired: false,
      avatarName: null,
    });
    expect((await moveMe(senior, world, "OBSERVER")).status).toBe(200); // อยู่กล่องนั้นแล้ว = ไม่เปลี่ยน

    const back = await moveMe(senior, world, "UNPAIRED");
    expect(back.body.member).toMatchObject({
      role: "SENIOR",
      baseRole: "SENIOR",
      effectiveRole: "SENIOR",
      avatarName: avatar,
      avatarKey: "fox",
    });
    // อยู่กล่องนั้นแล้ว: ช่องที่ส่งมาไม่ถูกใช้
    const same = await moveMe(senior, world, "UNPAIRED", { avatarName: "เปลี่ยนชื่อ", avatarKey: "cat" });
    expect(same.body.member).toMatchObject({ avatarName: avatar, avatarKey: "fox" });
  });

  it("น้องไปผู้สังเกตการณ์แล้วกลับมาเป็นน้อง · to ผิด 400 · คนนอกบ้าน 404", async () => {
    const world = await makeWorld();
    const [junior] = world.juniors;
    expect((await moveMe(junior, world, "OBSERVER")).body.member).toMatchObject({ role: "OBSERVER", baseRole: "JUNIOR" });
    expect((await moveMe(junior, world, "UNPAIRED")).body.member).toMatchObject({ role: "JUNIOR", baseRole: "JUNIOR" });
    expectError(await moveMe(junior, world, "PAIRED"), 400, "VALIDATION_ERROR");
    expectError(await moveMe(await signUp(), world, "OBSERVER"), 404, "POOL_NOT_FOUND");
  });

  it("มีคู่อยู่ → 409 PAIRED ทั้งสองฝ่าย ทั้งก่อนและหลังเริ่ม", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    for (const client of [senior, junior]) expectError(await moveMe(client, world, "OBSERVER"), 409, "PAIRED");
    expectError(await moveMe(senior, world, "UNPAIRED"), 409, "PAIRED");
    await startPool(world.id);
    expectError(await moveMe(junior, world, "OBSERVER"), 409, "PAIRED");
  });

  it("ผู้สร้างบ้านไปผู้สังเกตการณ์ได้โดยยังเป็นผู้ดูแล · กลับมาต้องตั้งอวตาร (กติกาชื่อเหมือนตอนเข้าบ้าน)", async () => {
    const world = await makeWorld();
    const { admin } = world;
    const out = await moveMe(admin, world, "OBSERVER");
    // ข้อมูลเก่า: ผู้สร้างยังไม่มีอวตาร (ทำหลังย้ายไปผู้สังเกตการณ์ เพราะพี่ที่เปิดบ้านจะถูกเติมให้ทันที)
    await sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL WHERE id = ?", [admin.member.id]);
    expect(out.body.member).toMatchObject({ role: "OBSERVER", baseRole: "SENIOR", isAdmin: true });
    expect((await me(admin, world)).needsAvatar).toBe(false);
    expect((await admin.get(at(world, "/pairings"))).status).toBe(200);

    expectError(await moveMe(admin, world, "UNPAIRED"), 400, "AVATAR_REQUIRED");
    expectError(await moveMe(admin, world, "UNPAIRED", { avatarName: "ครึ่งเดียว" }), 400, "AVATAR_REQUIRED");
    const taken = { avatarName: world.seniors[0].member.avatarName.toUpperCase(), avatarKey: "cat" };
    expectError(await moveMe(admin, world, "UNPAIRED", taken), 409, "AVATAR_NAME_TAKEN");
    const reveals = { avatarName: world.juniors[0].user.nickname, avatarKey: "cat" };
    expectError(await moveMe(admin, world, "UNPAIRED", reveals), 409, "AVATAR_NAME_REVEALS");
    expect((await memberRow(admin)).role).toBe("OBSERVER");

    const back = await moveMe(admin, world, "UNPAIRED", { avatarName: "ผู้สร้างบ้าน", avatarKey: "owl" });
    expect(back.body.member).toMatchObject({ role: "SENIOR", isAdmin: true, avatarName: "ผู้สร้างบ้าน", avatarKey: "owl" });
  });

  it("น้อง (ผู้สังเกตการณ์) ที่เป็นผู้ดูแล กลับกล่องยังไม่จับคู่ไม่ได้ → JUNIOR_ADMIN", async () => {
    const world = await makeWorld();
    const [junior] = world.juniors;
    await moveMe(junior, world, "OBSERVER");
    expect((await world.admin.patch(at(world, `/members/${junior.member.id}`), { isAdmin: true })).status).toBe(200);
    expectError(await moveMe(junior, world, "UNPAIRED"), 409, "JUNIOR_ADMIN");
    expectError(await move(world, junior, "UNPAIRED"), 409, "JUNIOR_ADMIN");
  });

  it("ข้อมูลเก่า (ผู้สร้างเป็นผู้สังเกตการณ์ ไม่มี base_role) ใช้ต่อได้ นับเป็นพี่", async () => {
    const world = await makeWorld();
    await sql("UPDATE pool_members SET role = 'OBSERVER', base_role = NULL WHERE id = ?", [world.admin.member.id]);
    expect((await me(world.admin, world)).member).toMatchObject({ role: "OBSERVER", baseRole: "SENIOR" });
    const back = await moveMe(world.admin, world, "UNPAIRED", { avatarName: "ของเก่า", avatarKey: "fox" });
    expect(back.body.member.role).toBe("SENIOR");
  });

  it("ย้ายได้ทุกช่วง (กำลังเล่น และเฉลยแล้ว)", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    await startPool(world.id);
    expect((await moveMe(senior, world, "OBSERVER")).status).toBe(200);
    expect((await moveMe(senior, world, "UNPAIRED")).body.member).toMatchObject({
      role: "SENIOR",
      effectiveRole: "OBSERVER", // เริ่มแล้วและยังไม่มีคู่ = สิทธิ์ผู้สังเกตการณ์
    });
    await reveal(world);
    expect((await moveMe(senior, world, "OBSERVER")).status).toBe(200);
  });
});

describe("ผู้ดูแลลากเข้ากล่อง", () => {
  it("เฉพาะผู้ดูแล · ไม่พบสมาชิก 404", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    expectError(await move(world, junior, "OBSERVER", senior), 403, "ADMIN_ONLY");
    expectError(await move(world, { member: { id: 999999 } }, "OBSERVER"), 404, "MEMBER_NOT_FOUND");
    await leave(junior, world);
    expectError(await move(world, junior, "OBSERVER"), 404, "MEMBER_NOT_FOUND");
  });

  it("พี่ที่มีน้อง 2 คน → ผู้สังเกตการณ์: คู่จบทุกคู่ น้องไปกล่องยังไม่จับคู่ · ห้องที่คุยแล้วเก็บไว้ ที่ไม่เคยคุยถูกลบ", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 2 });
    const [senior] = world.seniors;
    const [a, b] = world.juniors;
    const chatted = await pair(world, senior, a);
    const silent = await pair(world, senior, b);
    await send(a, chatted.roomId);

    const res = await move(world, senior, "OBSERVER");
    expect(res.status).toBe(200);
    expect(res.body.member).toMatchObject({ id: senior.member.id, role: "OBSERVER", baseRole: "SENIOR" });
    expect((await pairRows(chatted.id))[0].slot).toBeNull();
    expect(await pairRows(silent.id)).toEqual([]);

    const t = await table(world);
    expect(t.pairings).toEqual([]);
    expect(ids(t.unpairedJuniors)).toEqual([a.member.id, b.member.id]);
    expect(ids(t.unpairedSeniors)).toEqual([world.admin.member.id]);
    expect(t.observers).toEqual([expect.objectContaining({ id: senior.member.id, role: "OBSERVER", baseRole: "SENIOR" })]);
  });

  it("ลากน้องออกจากคู่ → กล่องยังไม่จับคู่: คู่จบ พี่ว่าง ห้องปิด สิทธิ์สวมรอยของคู่จบ", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [owner, friend] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, owner, junior);
    await pair(world, friend, await joinExtraJunior(world));
    await startPool(world.id);
    await send(owner, pairing.roomId);
    const { grant } = (await friend.post(at(world, "/grants"), { pairingId: pairing.id })).body;

    const res = await move(world, junior, "UNPAIRED");
    expect(res.body.member).toMatchObject({ id: junior.member.id, role: "JUNIOR", baseRole: "JUNIOR" });
    expect((await pairRows(pairing.id))[0].slot).toBeNull();
    expect(await grantRow(grant.id)).toEqual({ status: "ENDED", reason: "PAIR_CHANGED" });
    expectError(await send(junior, pairing.roomId), 409, "ROOM_CLOSED");
    expect(ids((await table(world)).unpairedSeniors)).toContain(owner.member.id);
  });

  it("อยู่กล่องนั้นแล้ว 200 ไม่เปลี่ยน · ผู้ดูแลตั้งอวตารแทนไม่ได้ · พลาดแล้วคู่ต้องไม่หาย", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    expect((await move(world, senior, "UNPAIRED")).body.member).toMatchObject({ role: "SENIOR" });

    await moveMe(world.admin, world, "OBSERVER");
    // ข้อมูลเก่า: ผู้สร้างยังไม่มีอวตาร (ทำหลังย้ายไปผู้สังเกตการณ์ เพราะพี่ที่เปิดบ้านจะถูกเติมให้ทันที)
    await sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL WHERE id = ?", [world.admin.member.id]);
    expectError(await move(world, world.admin, "UNPAIRED"), 400, "AVATAR_REQUIRED");
    await sql("UPDATE pool_members SET role = 'SENIOR' WHERE id = ?", [world.admin.member.id]);
    const pairing = await pair(world, world.admin, junior); // คำขอนี้ผ่านด่านสมาชิก → ผู้ดูแลถูกเติมอวตารให้
    await sql("UPDATE pool_members SET avatar_name = NULL, avatar_key = NULL WHERE id = ?", [world.admin.member.id]);
    const restore = breakAvatarFill(); // จำลองว่าเติมไม่สำเร็จ ด่านตอนย้ายถึงทำงาน
    try {
      expectError(await move(world, world.admin, "UNPAIRED"), 400, "AVATAR_REQUIRED");
    } finally {
      restore();
    }
    expect((await pairRows(pairing.id))[0].slot).toBe(junior.member.id);
  });
});

describe("ผู้ดูแลเตะออกจากบ้าน", () => {
  it("เฉพาะผู้ดูแล · เตะตัวเองไม่ได้ · ไม่พบสมาชิก 404", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    expectError(await kick(world, world.juniors[0], senior), 403, "ADMIN_ONLY");
    expectError(await kick(world, world.admin), 400, "CANNOT_KICK_SELF");
    expectError(await kick(world, { member: { id: 999999 } }), 404, "MEMBER_NOT_FOUND");
  });

  it("ผลเหมือนออกจากบ้าน + ถูกบันทึกว่าโดนเตะ · กลับเข้าด้วยรหัสได้", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 2 });
    const [target, other] = world.seniors;
    const [junior, junior2] = world.juniors;
    const pairing = await pair(world, target, junior);
    const otherPair = await pair(world, other, junior2);
    await world.admin.patch(at(world, `/members/${target.member.id}`), { isAdmin: true });
    await startPool(world.id);
    await send(target, pairing.roomId);
    const { grant } = (await target.post(at(world, "/grants"), { pairingId: otherPair.id })).body;
    const missionId = (await missionPost(target, world)).body.post.mission.id;

    const res = await kick(world, target);
    expect([res.status, res.body]).toEqual([200, { ok: true }]);
    expect(await memberRow(target)).toMatchObject({ status: "LEFT", isAdmin: 0, avatarName: target.member.avatarName });
    expect((await memberRow(target)).kickedAt).not.toBeNull();
    expect((await pairRows(pairing.id))[0].slot).toBeNull();
    expect(await grantRow(grant.id)).toEqual({ status: "ENDED", reason: "STOPPED" });
    const [mission] = await sql("SELECT status, cancelled_by_id AS by_ FROM missions WHERE id = ?", [missionId]);
    expect(mission).toEqual({ status: "CANCELLED", by_: world.admin.member.id });
    expectError(await target.get(at(world)), 404, "POOL_NOT_FOUND");
    expectError(await kick(world, target), 404, "MEMBER_NOT_FOUND");

    await join(world.id, world.codes.junior, target);
    expect(await memberRow(target)).toMatchObject({ status: "ACTIVE", role: "JUNIOR", isAdmin: 0 });
  });

  it("เตะก่อนเริ่มและไม่เคยคุย: คู่ถูกลบ อวตารว่าง · คนที่ออกเองยังกลับได้", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [target, leaver] = world.seniors;
    const pairing = await pair(world, target, world.juniors[0]);
    await kick(world, target);
    expect(await pairRows(pairing.id)).toEqual([]);
    expect(await memberRow(target)).toMatchObject({ status: "LEFT", avatarName: null });

    await leave(leaver, world);
    const again = await leaver.post("/api/pools/join", { code: world.codes.senior });
    expect(again.status).toBe(201);
    expect(again.body.member.avatarName).toMatch(/^พี่\d{4}$/);
  });

  it("ผู้ดูแลสองคนเตะกันพร้อมกัน บ้านยังต้องเหลือผู้ดูแล 1 คน", async () => {
    for (let round = 0; round < 6; round++) {
      const world = await makeWorld();
      const [second] = world.seniors;
      await world.admin.patch(at(world, `/members/${second.member.id}`), { isAdmin: true });
      const results = await Promise.all([kick(world, second), kick(world, world.admin, second)]);
      const statuses = results.map((r) => r.status).sort();
      expect(statuses[0]).toBe(200);
      expect([403, 404, 409]).toContain(statuses[1]);
      const [row] = await sql(
        "SELECT COUNT(*) AS n FROM pool_members WHERE pool_id = ? AND is_admin AND status = 'ACTIVE'",
        [world.id],
      );
      expect(row.n).toBe(1);
    }
  }, 30000);
});

describe("ตารางคู่กับรายชื่อแยกกล่องได้", () => {
  it("ผู้สังเกตการณ์อยู่ในช่อง observers ไม่ปนกับยังไม่จับคู่ · รายชื่อสมาชิกมี baseRole", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 2 });
    const [senior] = world.seniors;
    const [a, b] = world.juniors;
    await moveMe(a, world, "OBSERVER");
    await moveMe(senior, world, "OBSERVER");

    const t = await table(world);
    expect(ids(t.unpairedSeniors)).toEqual([world.admin.member.id]);
    expect(ids(t.unpairedJuniors)).toEqual([b.member.id]);
    expect(t.observers.map((m) => [m.id, m.baseRole])).toEqual([
      [senior.member.id, "SENIOR"],
      [a.member.id, "JUNIOR"],
    ]);
    const { members } = (await b.get(at(world, "/members"))).body;
    expect(members.find((m) => m.id === a.member.id)).toMatchObject({ role: "OBSERVER", baseRole: "JUNIOR" });
    expect(members.find((m) => m.id === b.member.id)).toMatchObject({ role: "JUNIOR", baseRole: "JUNIOR" });
    expectError(await pairRequest(world, senior, b), 400, "NOT_A_SENIOR");
    expectError(await pairRequest(world, world.admin, a), 400, "NOT_A_JUNIOR");
  });
});

describe("หลังเริ่ม: ไม่มีคู่ = สิทธิ์ผู้สังเกตการณ์", () => {
  // พี่ idle (ไม่มีคู่) · พี่ busy กับน้อง paired · น้อง waiting (ไม่มีคู่)
  async function playing() {
    const world = await makeWorld({ seniors: 2, juniors: 2 });
    const [idle, busy] = world.seniors;
    const [paired, waiting] = world.juniors;
    const pairing = await pair(world, busy, paired);
    return { world, idle, busy, paired, waiting, pairing };
  }

  it("ก่อนเริ่ม คนไม่มีคู่ยังใช้สิทธิ์ตามบทบาท", async () => {
    const s = await playing();
    expect((await post(s.idle, s.world)).status).toBe(201);
    expect((await dm(s.idle, s.world, s.busy)).status).toBe(201);
    expect((await dm(s.waiting, s.world, s.busy)).status).toBe(201);
    expect((await s.idle.get(at(s.world, "/karma/me"))).status).toBe(200);
    expect((await me(s.idle, s.world)).member).toMatchObject({ role: "SENIOR", effectiveRole: "SENIOR", isPaired: false });
  });

  it("พี่ไม่มีคู่: ภารกิจ สวมรอย คำใบ้ อวตาร ใช้ไม่ได้ · โพสต์ธรรมดา แชทตัวจริง คะแนน กระดาน ยังใช้ได้", async () => {
    const s = await playing();
    await startPool(s.world.id);
    const missionId = (await missionPost(s.busy, s.world)).body.post.mission.id;
    expect((await me(s.idle, s.world)).member).toMatchObject({ role: "SENIOR", effectiveRole: "OBSERVER", isPaired: false });
    expect((await me(s.busy, s.world)).member).toMatchObject({ effectiveRole: "SENIOR", isPaired: true });
    const list = (await s.idle.get("/api/pools")).body.pools;
    expect(list.find((p) => p.pool.id === s.world.id).member.effectiveRole).toBe("OBSERVER");

    expect((await post(s.idle, s.world)).status).toBe(201);
    expectError(await missionPost(s.idle, s.world), 403, "CANNOT_POST");
    const feed = (await s.idle.get(at(s.world, "/posts"))).body.posts;
    expect(feed.map((p) => p.kind)).not.toContain("MISSION");
    expectError(await s.idle.get(at(s.world, "/missions")), 404, "MISSION_NOT_FOUND");
    expectError(await s.idle.post(`/api/missions/${missionId}/interest`), 404, "MISSION_NOT_FOUND");
    expect((await dm(s.idle, s.world, s.busy)).status).toBe(201);
    expect((await dm(s.busy, s.world, s.idle)).status).toBe(200);
    expectError(await s.idle.post(at(s.world, "/grants"), { pairingId: s.pairing.id }), 403, "SENIOR_ONLY");
    expectError(await s.idle.get(at(s.world, "/grants")), 403, "SENIOR_ONLY");
    expect((await s.idle.get(at(s.world, "/karma/me"))).status).toBe(200);
    expectError(await s.idle.get(at(s.world, "/hints")), 403, "NO_HINTS_FOR_OBSERVER");
    const avatar = { avatarName: "เปลี่ยนไม่ได้", avatarKey: "cat" };
    expectError(await s.idle.patch(at(s.world, "/members/me"), avatar), 403, "SENIOR_ONLY");
    expectError(await s.idle.get(at(s.world, `/members/${s.busy.member.id}/juniors`)), 403, "NOT_ALLOWED");
    const { members } = (await s.idle.get(at(s.world, "/members"))).body;
    expect(members.find((m) => m.id === s.busy.member.id).avatarName).toBeNull();
    expect((await s.idle.get(at(s.world, "/leaderboard"))).status).toBe(200);
  });

  it("น้องไม่มีคู่: ทายกับคำใบ้ใช้ไม่ได้ · โพสต์ DM คะแนน กระดาน ได้เหมือนผู้สังเกตการณ์", async () => {
    const s = await playing();
    await startPool(s.world.id);
    expect((await post(s.waiting, s.world)).status).toBe(201);
    expectError(await s.waiting.put(at(s.world, "/guess"), { seniorId: s.busy.member.id }), 403, "JUNIOR_ONLY");
    expectError(await s.waiting.get(at(s.world, "/hints")), 403, "NO_HINTS_FOR_OBSERVER");
    expect((await dm(s.waiting, s.world, s.busy)).status).toBe(201);
    expect((await s.waiting.get(at(s.world, "/karma/me"))).status).toBe(200);
    expect((await s.waiting.get(at(s.world, "/leaderboard"))).status).toBe(200);
    expectError(await s.paired.get(at(s.world, "/leaderboard")), 403, "LEADERBOARD_HIDDEN");
  });

  it("เสียคู่กลางเกม: ประวัติคู่ยังอ่านได้ ห้องตัวจริงยังอยู่ คะแนนเก็บไว้ · จับคู่ใหม่แล้วสิทธิ์กลับมา", async () => {
    const s = await playing();
    const direct = (await dm(s.busy, s.world, s.idle)).body.room;
    await startPool(s.world.id);
    await send(s.busy, s.pairing.roomId);
    expect(await karmaCount(s.busy)).toBe(1);
    await s.world.admin.del(at(s.world, `/pairings/${s.pairing.id}`));

    expect((await s.busy.get(`/api/rooms/${s.pairing.roomId}`)).body.room).toMatchObject({ closed: true });
    expect((await s.paired.get(`/api/rooms/${s.pairing.roomId}/messages`)).body.messages).toHaveLength(1);
    expect(ids(await myRooms(s.busy, s.world)).sort()).toEqual([s.pairing.roomId, direct.id].sort());
    expect((await s.busy.get(`/api/rooms/${direct.id}`)).body.room).toMatchObject({ canSend: true });
    expect(await karmaCount(s.busy)).toBe(1);

    await pair(s.world, s.busy, s.paired);
    expect((await me(s.busy, s.world)).member.effectiveRole).toBe("SENIOR");
    expect((await s.busy.get(at(s.world, "/karma/me"))).body.total).toBe(1);
    expect(ids(await myRooms(s.busy, s.world))).toContain(s.pairing.roomId);
  });

  it("ห้องตัวจริงกับคนที่เสียคู่ไป: ยังคุยกันต่อได้", async () => {
    const s = await playing();
    await pair(s.world, s.idle, s.waiting);
    await startPool(s.world.id);
    const direct = (await dm(s.busy, s.world, s.idle)).body.room;
    expect((await send(s.busy, direct.id)).status).toBe(201);
    await s.world.admin.del(at(s.world, `/pairings/${(await table(s.world)).pairings.at(-1).id}`));

    const { room } = (await s.busy.get(`/api/rooms/${direct.id}`)).body;
    expect(room).toMatchObject({ canSend: true, closed: false });
    expect((await s.busy.get(`/api/rooms/${direct.id}/messages`)).body.messages).toHaveLength(1);
    expect((await send(s.busy, direct.id)).status).toBe(201);
  });

  it("คนสวมรอยที่เสียคู่: สิทธิ์จบทันที และคำขอที่ค้างไว้อนุญาตไม่ได้", async () => {
    const world = await makeWorld({ seniors: 3, juniors: 3 });
    const [owner, friend, owner2] = world.seniors;
    const [j1, j2, j3] = world.juniors;
    const first = await pair(world, owner, j1);
    const second = await pair(world, owner2, j2);
    const mine = await pair(world, friend, j3);
    await startPool(world.id);
    const active = (await friend.post(at(world, "/grants"), { pairingId: first.id })).body.grant;
    await owner.post(`/api/grants/${active.id}/accept`);
    const pending = (await friend.post(at(world, "/grants"), { pairingId: second.id })).body.grant;
    expect((await send(friend, first.roomId, "สวมรอยอยู่")).status).toBe(201);

    await world.admin.del(at(world, `/pairings/${mine.id}`));
    expect(await grantRow(active.id)).toEqual({ status: "ENDED", reason: "STOPPED" });
    expect(await grantRow(pending.id)).toEqual({ status: "ENDED", reason: "STOPPED" });
    expectError(await send(friend, first.roomId, "ยังได้ไหม"), 403, "GRANT_EXPIRED");
    expectError(await owner2.post(`/api/grants/${pending.id}/accept`), 409, "GRANT_NOT_PENDING");
  });

  it("ภารกิจกับคนที่เสียคู่: ไม่ส่งการ์ดหาเจ้าของ เลือกเขาทำไม่ได้ และไม่ได้แต้ม", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 2 });
    const [owner, doer] = world.seniors;
    const ownerPair = await pair(world, owner, world.juniors[0]);
    const doerPair = await pair(world, doer, world.juniors[1]);
    await startPool(world.id);
    const first = (await missionPost(owner, world)).body.post.mission.id;
    const second = (await missionPost(owner, world)).body.post.mission.id;
    await doer.post(`/api/missions/${first}/interest`);
    await owner.post(`/api/missions/${first}/accept`, { doerId: doer.member.id });
    await doer.post(`/api/missions/${first}/submit`);
    await doer.post(`/api/missions/${second}/interest`);

    await world.admin.del(at(world, `/pairings/${doerPair.id}`));
    expectError(await owner.post(`/api/missions/${second}/accept`, { doerId: doer.member.id }), 409, "DOER_NOT_INTERESTED");
    const confirmed = await owner.post(`/api/missions/${first}/confirm`);
    expect(confirmed.body.karma.doer).toMatchObject({ awarded: false });
    expect(confirmed.body.karma.giver).toMatchObject({ awarded: true });

    await pair(world, doer, world.juniors[1]);
    const third = (await missionPost(owner, world)).body.post.mission.id;
    await world.admin.del(at(world, `/pairings/${ownerPair.id}`));
    const cards = () => sql("SELECT id FROM messages WHERE mission_id = ?", [third]);
    expect((await doer.post(`/api/missions/${third}/interest`)).status).toBe(200);
    expect(await cards()).toEqual([]);
  });

  it("เฉลยแล้วก็ยังใช้กติกาเดียวกัน · ผู้ดูแลที่ไม่มีคู่ยังจัดการบ้านได้", async () => {
    const s = await playing();
    await startPool(s.world.id);
    await reveal(s.world);
    expectError(await missionPost(s.idle, s.world), 403, "CANNOT_POST");
    expect((await post(s.busy, s.world)).status).toBe(201);
    expect((await me(s.world.admin, s.world)).member.effectiveRole).toBe("OBSERVER");
    expect((await move(s.world, s.waiting, "OBSERVER")).status).toBe(200);
  });
});

describe("กดชนกัน", () => {
  async function activeObservers(poolId) {
    return sql(
      `SELECT p.id FROM pairings p
         JOIN pool_members s ON s.id = p.senior_id JOIN pool_members j ON j.id = p.junior_id
        WHERE p.pool_id = ? AND p.active_junior_id IS NOT NULL
          AND (s.role = 'OBSERVER' OR j.role = 'OBSERVER' OR s.status = 'LEFT' OR j.status = 'LEFT')`,
      [poolId],
    );
  }
  const race = async (make) => {
    const world = await makeWorld({ seniors: 1, juniors: 1 });
    await startPool(world.id);
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const results = await Promise.all(make(world, senior, junior));
    for (const res of results) expect(res.status).toBeLessThan(500);
    expect(await activeObservers(world.id)).toEqual([]);
  };

  it("จับคู่ชนกับย้ายตัวเองไปผู้สังเกตการณ์ → ไม่มีคู่ที่มีผู้สังเกตการณ์", async () => {
    for (let i = 0; i < 15; i++) {
      await race((world, senior, junior) => [pairRequest(world, senior, junior), moveMe(senior, world, "OBSERVER")]);
      await race((world, senior, junior) => [moveMe(junior, world, "OBSERVER"), pairRequest(world, senior, junior)]);
    }
  }, 60000);

  it("สุ่มจับคู่/จับด้วยมือ ชนกับย้าย ออก เตะ → ไม่มีคู่ที่ค้างกับคนที่ไม่อยู่แล้ว", async () => {
    for (let i = 0; i < 6; i++) {
      for (const other of [
        (world, senior) => moveMe(senior, world, "OBSERVER"),
        (world, senior) => leave(senior, world),
        (world, senior) => kick(world, senior),
      ]) {
        const world = await makeWorld();
        const [senior] = world.seniors;
        const results = await Promise.all([world.admin.post(at(world, "/pairings/random")), other(world, senior)]);
        // ย้ายตัวเองหลังโดนสุ่มจับคู่ = 409 PAIRED ได้ ที่ต้องไม่เกิดคือ 500 หรือคู่ค้าง
        for (const res of results) expect(res.status).toBeLessThan(500);
        expect(await activeObservers(world.id)).toEqual([]);
        await race((w, s, j) => [pairRequest(w, s, j), leave(j, w)]);
      }
    }
  }, 60000);
});

function pairRequest(world, senior, junior) {
  return world.admin.post(at(world, "/pairings"), { seniorId: senior.member.id, juniorId: junior.member.id });
}

async function joinExtraJunior(world) {
  const client = await signUp();
  const res = await client.post("/api/pools/join", { code: world.codes.junior });
  client.member = res.body.member;
  return client;
}
