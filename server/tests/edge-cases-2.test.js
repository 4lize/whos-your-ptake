// กรณีขอบที่พอร์ตมาจากเทสต์ของ backend เดิม ชุดที่ 2: สิทธิ์ บ้าน แต้ม ภารกิจ ห้องแชท
import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client, close, pool as dbPool, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, inHours, join, joinJunior, joinSenior, makeWorld, pair, setTimes, startPool, pairUpIdle } from "./helpers/world.js";

const require = createRequire(import.meta.url);
const { awardKarma } = require("../routes/karma.js");

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const send = (client, roomId, body, extra) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const dm = (world, client, target) => client.post(at(world, "/dm"), { targetMemberId: target.member.id });
const leave = (client, world) => client.del(at(world, "/members/me"));
const reveal = (world) => sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
const count = async (query, params) => Number((await sql(query, params))[0].n);
const members = async (client, world) => (await client.get(at(world, "/members"))).body.members;
async function observer(world) {
  const client = await join(world.id, world.codes.junior, await signUp());
  await sql("UPDATE pool_members SET role = 'OBSERVER' WHERE id = ?", [client.member.id]);
  return client;
}
const tryJoin = (client, code, extra = {}) => client.post("/api/pools/join", { code, ...extra });

describe("error handler กลาง", () => {
  const login = () => new Client().post("/api/auth/login", { email: "a@example.com", password: "password123" });
  const failOnce = (error) => vi.spyOn(dbPool, "query").mockRejectedValueOnce(error);

  it("error ที่ไม่รู้จัก → 500 ไม่หลุดรายละเอียด · unique ชนที่ไม่ได้ดัก → 409 CONFLICT", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    failOnce(new Error("password=hunter2 ที่ host ลับ"));
    const crashed = await login();
    expectError(crashed, 500, "INTERNAL");
    expect(JSON.stringify(crashed.body)).not.toContain("hunter2");
    failOnce(Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" }));
    expectError(await login(), 409, "CONFLICT");
    log.mockRestore();
    vi.restoreAllMocks();
  });
});

describe("รหัสเข้าบ้าน + สร้างบ้าน", () => {
  const regenerate = (client, world, role) => client.post(at(world, "/codes/regenerate"), { role });

  it("เปลี่ยนรหัส: รหัสใหม่ให้บทบาทเดิม · บ้านอื่นไม่โดน · ผู้ดูแลเท่านั้น", async () => {
    const world = await makeWorld();
    const other = await makeWorld({ seniors: 0, juniors: 0 });
    expectError(await regenerate(world.seniors[0], world, "JUNIOR"), 403, "ADMIN_ONLY");
    expectError(await regenerate(await signUp(), world, "JUNIOR"), 404, "POOL_NOT_FOUND");
    expectError(await regenerate(new Client(), world, "JUNIOR"), 401, "UNAUTHORIZED");
    expectError(await regenerate(world.admin, world, "BOSS"), 400, "VALIDATION_ERROR");

    const { codes } = (await regenerate(world.admin, world, "JUNIOR")).body;
    expect((await joinJunior({ id: world.id, codes })).member.role).toBe("JUNIOR");
    expect((await other.admin.get(at(other))).body.codes).toEqual(other.codes);
  });

  it("สุ่มได้รหัสที่มีคนใช้แล้ว → สุ่มใหม่เอง", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const real = dbPool.query.bind(dbPool);
    let failed = false;
    vi.spyOn(dbPool, "query").mockImplementation((query, params) => {
      if (!failed && String(query).startsWith("UPDATE join_codes")) {
        failed = true;
        return Promise.reject(Object.assign(new Error("dup"), { code: "ER_DUP_ENTRY" }));
      }
      return real(query, params);
    });
    const res = await regenerate(world.admin, world, "SENIOR");
    vi.restoreAllMocks();
    expect([failed, res.status]).toEqual([true, 200]);
    expect(res.body.codes.senior).not.toBe(world.codes.senior);
  });

  it("สร้างบ้านต้องล็อกอิน", async () => {
    const res = await new Client().post("/api/pools", { name: "x", startAt: inHours(1), endAt: inHours(2) });
    expectError(res, 401, "UNAUTHORIZED");
  });
});

describe("เข้าบ้านพร้อมตั้งอวตาร", () => {
  it("ขาดช่องใดช่องหนึ่ง / รูปผิด → 400 และไม่เป็นสมาชิก · ชื่อตรงชื่อเล่นแบบต่างตัวพิมพ์ → 409", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    await joinJunior(world, await signUp({ nickname: "Mango" }));
    const user = await signUp();
    const code = world.codes.senior;
    expectError(await tryJoin(user, code, { askAvatar: true, avatarName: "ก" }), 400, "AVATAR_REQUIRED");
    expectError(await tryJoin(user, code, { askAvatar: true, avatarKey: "fox" }), 400, "AVATAR_REQUIRED");
    expectError(await tryJoin(user, code, { avatarName: "ก", avatarKey: "../x" }), 400, "VALIDATION_ERROR");
    expectError(await tryJoin(user, code, { avatarName: "mANGO", avatarKey: "fox" }), 409, "AVATAR_NAME_REVEALS");
    expectError(await user.get(at(world)), 404, "POOL_NOT_FOUND");

    const ok = await tryJoin(user, code, { avatarName: "ก", avatarKey: "fox" });
    expect(ok.body).toMatchObject({ needsAvatar: false, member: { avatarName: "ก", avatarKey: "fox" } });
    expectError(await tryJoin(user, code, { avatarName: "ข", avatarKey: "cat" }), 409, "ALREADY_MEMBER");
    expect((await user.get(at(world))).body.member.avatarName).toBe("ก");

    await reveal(world);
    const late = await tryJoin(await signUp(), code, { avatarName: "สาย", avatarKey: "fox" });
    expectError(late, 409, "POOL_REVEALED");
  });
});

describe("ผู้ดูแล โปรไฟล์ และการมองเห็นอวตาร", () => {
  const flag = (client, world, target, isAdmin) => client.patch(at(world, `/members/${target.member.id}`), { isAdmin });

  it("ตั้ง/ถอดได้ระหว่างเล่นและหลังเฉลย คู่ยังอยู่ · ส่ง false ให้น้องได้ · 404/403/401", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    await startPool(world.id);
    expect((await flag(world.admin, world, senior, true)).body.member).toMatchObject({ isAdmin: true, role: "SENIOR" });
    await reveal(world);
    expect((await flag(world.admin, world, senior, false)).body.member.isAdmin).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM pairings WHERE id = ? AND active_junior_id IS NOT NULL", [pairing.id])).toBe(1);
    expect((await flag(world.admin, world, junior, false)).status).toBe(200);

    const other = await makeWorld();
    for (const target of [{ member: { id: 999999 } }, other.seniors[0]]) {
      expectError(await flag(world.admin, world, target, true), 404, "MEMBER_NOT_FOUND");
      expectError(await world.admin.get(at(world, `/members/${target.member.id}`)), 404, "MEMBER_NOT_FOUND");
    }
    expectError(await flag(junior, world, senior, true), 403, "ADMIN_ONLY");
    expectError(await flag(other.admin, world, senior, true), 404, "POOL_NOT_FOUND");
    expectError(await other.admin.get(at(world, `/members/${senior.member.id}`)), 404, "POOL_NOT_FOUND");
    expectError(await flag(new Client(), world, senior, true), 401, "UNAUTHORIZED");
    await sql("UPDATE pool_members SET status = 'LEFT' WHERE id = ?", [junior.member.id]);
    expectError(await flag(world.admin, world, junior, false), 404, "MEMBER_NOT_FOUND");
  });

  it("แก้อวตารได้หลังเริ่มและหลังเฉลย · ค่าค้างบนคนที่ไม่ใช่พี่ถูกซ่อน", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const rename = (avatarName) => senior.patch(at(world, "/members/me"), { avatarName, avatarKey: "owl" });
    await pairUpIdle(world, senior);
    await startPool(world.id);
    expect((await rename("หลังเริ่ม")).status).toBe(200);

    await sql("UPDATE pool_members SET avatar_name = 'ค้าง', avatar_key = 'cat' WHERE id = ?", [junior.member.id]);
    const stale = (await members(senior, world)).find((m) => m.id === junior.member.id);
    expect(stale).toMatchObject({ avatarName: null, avatarKey: null });

    await reveal(world);
    expect((await rename("หลังเฉลย")).status).toBe(200);
  });

  it("ผู้ดูแลที่เป็นผู้ชมเห็นว่าอวตารเป็นใครก่อนเฉลย · ผู้ชมธรรมดา น้อง และผู้ดูแลที่เดิมเป็นน้อง ไม่เห็น", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 3 });
    const [senior, watcher] = world.seniors;
    const [junior, quiet, promoted] = world.juniors;
    await pair(world, senior, junior);
    await startPool(world.id);
    // watcher = พี่ที่ย้ายไปผู้ชม · promoted = น้องที่ย้ายไปผู้ชมแล้วถูกตั้งเป็นผู้ดูแล · quiet = น้องที่ยังไม่มีคู่
    await sql("UPDATE pool_members SET role = 'OBSERVER', base_role = 'SENIOR' WHERE id IN (?, ?)", [
      world.admin.member.id,
      watcher.member.id,
    ]);
    await sql("UPDATE pool_members SET role = 'OBSERVER', base_role = 'JUNIOR' WHERE id = ?", [promoted.member.id]);
    expect((await flag(world.admin, world, promoted, true)).status).toBe(200);

    const alias = senior.member.avatarName;
    const seen = async (viewer) => {
      const listed = (await members(viewer, world)).find((m) => m.id === senior.member.id);
      const profile = (await viewer.get(at(world, `/members/${senior.member.id}`))).body.member;
      expect(profile.avatarName).toBe(listed.avatarName);
      return listed.avatarName;
    };
    expect(await seen(world.admin)).toBe(alias);
    for (const viewer of [watcher, junior, quiet, promoted]) expect(await seen(viewer)).toBeNull();
  });
});

describe("แก้บ้าน: สิทธิ์ ค่าผิด และการล็อกแถว", () => {
  it("ผู้ดูแลเท่านั้น · ช่องที่ห้ามแก้ถูกเมิน · ค่าผิด 400 · เลยวันจบแล้วเลื่อน endAt ไม่ได้", async () => {
    const world = await makeWorld();
    expectError(await (await signUp()).patch(at(world), { name: "x" }), 404, "POOL_NOT_FOUND");
    expectError(await new Client().patch(at(world), { name: "x" }), 401, "UNAUTHORIZED");
    expectError(await world.admin.patch(at(world), { name: "  " }), 400, "VALIDATION_ERROR");
    expectError(await world.admin.patch(at(world), { startAt: "พรุ่งนี้" }), 400, "VALIDATION_ERROR");
    const res = await world.admin.patch(at(world), { phase: "REVEALED", createdById: 1 });
    expect(res.body.pool.phase).not.toBe("REVEALED");

    await setTimes(world.id, -48, -1);
    expectError(await world.admin.patch(at(world), { endAt: inHours(48) }), 409, "POOL_REVEALED");
  });

  // อีกคนถือล็อกแถวบ้านอยู่แล้วเปลี่ยนสถานะ → คำขอแก้ต้องรอ แล้วตัดสินจากค่าใหม่
  async function whileLocked(world, change, request) {
    const conn = await dbPool.getConnection();
    await conn.beginTransaction();
    await conn.query("SELECT id FROM pools WHERE id = ? FOR UPDATE", [world.id]);
    await conn.query(`UPDATE pools SET ${change} WHERE id = ?`, [new Date(Date.now() - 60_000), world.id]);
    const pending = request();
    await new Promise((r) => setTimeout(r, 300));
    await conn.commit();
    conn.release();
    return pending;
  }

  it("มีคนกดเฉลย/บ้านเริ่มตัดหน้า → 409 และไม่บันทึกอะไร", async () => {
    const world = await makeWorld();
    const revealed = await whileLocked(world, "end_at = ?", () =>
      world.admin.patch(at(world), { name: "ห้ามบันทึก", endAt: inHours(999) }),
    );
    expectError(revealed, 409, "POOL_REVEALED");
    const second = await makeWorld();
    const started = await whileLocked(second, "start_at = ?", () =>
      second.admin.patch(at(second), { name: "ห้ามบันทึก", startAt: inHours(5) }),
    );
    expectError(started, 409, "POOL_STARTED");
    expect(await count("SELECT COUNT(*) AS n FROM pools WHERE name = 'ห้ามบันทึก'", [])).toBe(0);
  });
});

describe("จับคู่", () => {
  it("สุ่ม: ผู้ชมไม่ถูกจับ ห้องมีสองคน · กดซ้ำไม่เปลี่ยน · ผู้ดูแลเท่านั้น · ยกเลิกก่อนเริ่ม = ลบ", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const watcher = await observer(world);
    const random = (client) => client.post(at(world, "/pairings/random"));
    expectError(await random(world.seniors[0]), 403, "ADMIN_ONLY");
    const first = (await random(world.admin)).body;
    expect(first.pairings).toHaveLength(1);
    expect(first.unpairedSeniors).toHaveLength(2);
    expect(JSON.stringify(first.pairings)).not.toContain(watcher.user.nickname);
    const [{ id, roomId }] = first.pairings;
    expect(await count("SELECT COUNT(*) AS n FROM chat_room_members WHERE room_id = ?", [roomId])).toBe(2);
    expect((await random(world.admin)).body).toEqual(first);

    expect((await world.admin.del(at(world, `/pairings/${id}`))).status).toBe(204);
    expect(await count("SELECT COUNT(*) AS n FROM pairings WHERE id = ?", [id])).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM chat_rooms WHERE id = ?", [roomId])).toBe(0);
  });

  it("ฐานข้อมูลเองไม่ยอมให้น้องมีคู่ที่ใช้งานอยู่ 2 คู่", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, a, junior);
    const second = sql(
      "INSERT INTO pairings (pool_id, senior_id, junior_id, active_junior_id) VALUES (?, ?, ?, ?)",
      [world.id, b.member.id, junior.member.id, junior.member.id],
    );
    await expect(second).rejects.toMatchObject({ code: "ER_DUP_ENTRY" });
  });
});

describe("ห้องแชท: ห้องคู่และห้องตัวจริง", () => {
  it("น้องคนอื่นและผู้ชมเข้าห้องคู่ไม่ได้ · หลังเฉลยคุยได้แต่ไม่ได้แต้ม", async () => {
    const world = await makeWorld({ juniors: 2 });
    const [senior] = world.seniors;
    const [junior, otherJunior] = world.juniors;
    const { roomId } = await pair(world, senior, junior);
    await startPool(world.id);
    for (const client of [otherJunior, await observer(world)]) {
      expectError(await client.get(`/api/rooms/${roomId}/messages`), 404, "ROOM_NOT_FOUND");
      expectError(await send(client, roomId, "x"), 404, "ROOM_NOT_FOUND");
    }
    await reveal(world);
    expect((await send(junior, roomId, "ขอบคุณค่ะ")).status).toBe(201);
    expect(await count("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ?", [junior.member.id])).toBe(0);
  });

  it("น้อง↔น้องได้ ห้องคู่ไม่โดน · ก่อนเริ่มก็ส่งได้ · รายชื่อห้องมีเฉพาะสองฝ่าย", async () => {
    const world = await makeWorld({ juniors: 2 });
    const [senior] = world.seniors;
    const [a, b] = world.juniors;
    const { roomId } = await pair(world, senior, a);
    const { room } = (await dm(world, a, b)).body;
    expect(room).toMatchObject({ type: "DIRECT", counterpartRole: "JUNIOR" });
    expect((await send(a, room.id, "hi")).status).toBe(201);

    await pairUpIdle(world, b);
    await startPool(world.id);
    expect((await send(a, room.id, "เพื่อน")).status).toBe(201);
    expect((await senior.get(`/api/rooms/${roomId}/messages`)).body.messages).toEqual([]);
    const listed = async (client) =>
      (await client.get(at(world, "/rooms"))).body.rooms.find((r) => r.id === room.id);
    expect(await listed(b)).toMatchObject({
      lastMessage: { body: "เพื่อน" },
      counterpart: { as: "MEMBER", realName: a.user.realName },
    });
    expect((await listed(a)).counterpart.realName).toBe(b.user.realName);
    for (const client of [senior, world.admin]) expect(await listed(client)).toBeUndefined();
  });

  it("เปิดห้องตัวจริงไม่ได้: คนบ้านอื่น คนที่ออกแล้ว คนนอก ไม่ล็อกอิน body ผิด · ผู้ชมอ่านห้องคนอื่นไม่ได้", async () => {
    const world = await makeWorld({ seniors: 2 });
    const other = await makeWorld();
    const [a, b] = world.seniors;
    expectError(await dm(world, a, other.seniors[0]), 404, "MEMBER_NOT_FOUND");
    expectError(await dm(world, other.admin, a), 404, "POOL_NOT_FOUND");
    expectError(await dm(world, new Client(), a), 401, "UNAUTHORIZED");
    expectError(await a.post(at(world, "/dm"), {}), 400, "VALIDATION_ERROR");
    const { room } = (await dm(world, a, world.admin)).body;
    const watcher = await observer(world);
    for (const client of [watcher, b, other.admin]) {
      expectError(await client.get(`/api/rooms/${room.id}/messages`), 404, "ROOM_NOT_FOUND");
    }
    await leave(b, world);
    expectError(await dm(world, a, b), 404, "MEMBER_NOT_FOUND");
  });
});

describe("สวมรอย", () => {
  async function scene() {
    const world = await makeWorld({ seniors: 3 });
    const [owner, friend, other] = world.seniors;
    const pairing = await pair(world, owner, world.juniors[0]);
    await pairUpIdle(world, friend, other);
    await startPool(world.id);
    const ask = (client) => client.post(at(world, "/grants"), { pairingId: pairing.id });
    const act = (client, id, action) => client.post(`/api/grants/${id}/${action}`);
    return { world, owner, friend, other, roomId: pairing.roomId, ask, act };
  }

  it("คำขอยังไม่เปิดห้อง · คนขอยกเลิกคำขอค้างได้ · ผู้ชมขอไม่ได้", async () => {
    const s = await scene();
    expectError(await s.ask(await observer(s.world)), 403, "SENIOR_ONLY");
    const { grant } = (await s.ask(s.friend)).body;
    expectError(await s.friend.get(`/api/rooms/${s.roomId}`), 404, "ROOM_NOT_FOUND");
    expect((await s.act(s.friend, grant.id, "end")).body.grant.status).toBe("ENDED");
    expectError(await s.act(s.owner, grant.id, "accept"), 409, "GRANT_NOT_PENDING");
  });

  it("หมดอายุแล้วสถานะเป็น EXPIRED ข้อความเก่ายังอยู่ · คนสวมรอยคนถัดไปไม่รู้ว่าใครเคยสวม", async () => {
    const s = await scene();
    const first = (await s.ask(s.friend)).body.grant;
    await s.act(s.owner, first.id, "accept");
    await send(s.friend, s.roomId, "จากคนแรก");
    await sql("UPDATE impersonation_grants SET expires_at = ? WHERE id = ?", [new Date(Date.now() - 1000), first.id]);
    const list = (await s.owner.get(at(s.world, "/grants?as=granter"))).body.grants;
    expect(list.find((g) => g.id === first.id).status).toBe("EXPIRED");

    const second = (await s.ask(s.other)).body.grant;
    await s.act(s.owner, second.id, "accept");
    const seen = (await s.other.get(`/api/rooms/${s.roomId}/messages`)).body.messages;
    expect(seen.map((m) => m.body)).toEqual(["จากคนแรก"]);
    const raw = JSON.stringify(seen);
    for (const secret of ["impersonatedBy", "realSender", s.friend.user.realName]) expect(raw).not.toContain(secret);
  });
});

describe("บันทึกแต้ม (awardKarma)", () => {
  it("เก็บวันแบบไทย · เหตุการณ์ซ้ำได้ครั้งเดียว · ครบเพดานแล้ววันถัดไปเริ่มใหม่ · คนบ้านอื่น = NOT_MEMBER", async () => {
    const world = await makeWorld();
    const other = await makeWorld();
    const [junior] = world.juniors;
    await pairUpIdle(world, junior);
    await setTimes(world.id, -1, 96);
    const now = new Date();
    const award = (sourceId, extra = {}) =>
      awardKarma(dbPool, { poolId: world.id, memberId: junior.member.id, type: "MESSAGE", sourceId, now, ...extra });

    expect(await award(1)).toEqual({ awarded: true, points: 1 });
    expect(await award(1)).toMatchObject({ awarded: false, reason: "DUPLICATE" });
    const [row] = await sql("SELECT day_key AS day FROM karma_events WHERE member_id = ?", [junior.member.id]);
    expect(row.day).toBe(new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10));
    for (let id = 2; id <= 10; id++) await award(id);
    expect((await award(11)).awarded).toBe(false);
    expect((await award(12, { now: new Date(now.getTime() + 24 * 3_600_000) })).awarded).toBe(true);
    expect((await award(13, { type: "MISSION_DONE" })).awarded).toBe(false);
    expect(await award(14, { memberId: other.juniors[0].member.id })).toMatchObject({ reason: "NOT_MEMBER" });
    expect(await award(15, { memberId: 999999 })).toMatchObject({ reason: "NOT_MEMBER" });
  });

  it("กระดานอันดับมีเฉพาะสมาชิกที่ยังอยู่ของบ้านนี้ · คนนอก 404", async () => {
    const world = await makeWorld({ seniors: 2 });
    await makeWorld();
    await leave(world.seniors[1], world);
    const res = await world.admin.get(at(world, "/leaderboard"));
    expect(res.body.top).toHaveLength(2);
    expectError(await (await signUp()).get(at(world, "/leaderboard")), 404, "POOL_NOT_FOUND");
  });
});

describe("ภารกิจ", () => {
  async function scene() {
    const world = await makeWorld({ seniors: 3 });
    const [owner, doer, other] = world.seniors;
    await pairUpIdle(world, owner, doer, other);
    await startPool(world.id);
    const made = await owner.post(at(world, "/posts"), {
      kind: "MISSION",
      body: "ช่วยหน่อย",
      mission: { title: "งาน", tag: "OTHER" },
    });
    const act = (client, command, body) => client.post(`/api/missions/${made.body.post.mission.id}/${command}`, body);
    return { world, owner, doer, other, junior: world.juniors[0], act };
  }

  it("พี่อีกคนกดสนใจได้การ์ดในห้องของตัวเอง · ถูกปฏิเสธแล้วไม่มีห้องหรือการ์ด", async () => {
    const s = await scene();
    expect((await s.act(s.owner, "interest")).status).toBe(403);
    expect((await s.act(s.junior, "interest")).status).toBe(404);
    expectError(await s.act(s.junior, "accept", { doerId: s.doer.member.id }), 404, "MISSION_NOT_FOUND");
    const rooms = () =>
      count("SELECT COUNT(*) AS n FROM chat_rooms WHERE pool_id = ? AND type = 'DIRECT'", [s.world.id]);
    expect(await rooms()).toBe(0);

    await s.act(s.doer, "interest");
    await s.act(s.other, "interest");
    expect(await rooms()).toBe(2);
    const mine = (await s.owner.get(at(s.world, "/rooms"))).body.rooms;
    expect(mine.filter((r) => r.type === "DIRECT")).toHaveLength(2);

    await reveal(s.world);
    expectError(await s.act(s.other, "interest"), 409, "POOL_NOT_RUNNING");
    expect(await rooms()).toBe(2);
  });
});

describe("เฉลย / ยกเลิกเฉลย", () => {
  it("ผลเฉลย: น้องไม่มีคู่ = ไม่มีถูกผิด · นับข้อความสวมรอยของคู่ที่จบแล้วด้วย ไม่รวมบ้านอื่น", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 2 });
    const [owner, friend] = world.seniors;
    const [junior, lonely] = world.juniors;
    const pairing = await pair(world, owner, junior);
    await pairUpIdle(world, friend);
    // ทายก่อนเริ่ม: หลังเริ่มแล้วน้องที่ไม่มีคู่ทายไม่ได้ (สิทธิ์ผู้สังเกตการณ์)
    expect((await lonely.put(at(world, "/guess"), { seniorId: owner.member.id })).status).toBe(200);
    await startPool(world.id);
    const { grant } = (await friend.post(at(world, "/grants"), { pairingId: pairing.id })).body;
    await owner.post(`/api/grants/${grant.id}/accept`);
    await send(friend, pairing.roomId, "สวมอยู่");
    await world.admin.del(at(world, `/pairings/${pairing.id}`));
    // เว้นให้คนละมิลลิวินาที: คู่ที่จบ "ตั้งแต่เวลาเฉลยเป็นต้นไป" นับว่ายังคู่กันตอนเฉลย
    await new Promise((resolve) => setTimeout(resolve, 5));
    await reveal(world);

    const mine = (await lonely.get(at(world, "/guess"))).body;
    expect(mine.correct).toBeNull();
    const result = (await world.admin.get(at(world, "/reveal"))).body;
    expect(result.pairs.map((p) => p.pairingId)).not.toContain(pairing.id);
    expect(result.impersonations.map((i) => [i.roomId, i.messageCount])).toEqual([[pairing.roomId, 1]]);
  });

  it("ยกเลิกเฉลย: คนนอก 404 · ส่ง endAt = เลื่อนวันจบ · คำใบ้ แต้ม คำทายอยู่ครบและแก้คำทายได้", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [senior, other] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    await pairUpIdle(world, other); // ทายได้เฉพาะพี่ที่มีคู่
    await startPool(world.id);
    await senior.put(`/api/pairings/${pairing.id}/hints/1`, { body: "ใบ้" });
    await send(junior, pairing.roomId, "hi");
    await junior.put(at(world, "/guess"), { seniorId: senior.member.id });
    const snapshot = () =>
      sql(
        `SELECT (SELECT COUNT(*) FROM hints) AS h, (SELECT COUNT(*) FROM karma_events) AS k`,
      );
    const before = await snapshot();
    await reveal(world);

    const undo = (client, body = {}) => client.post(at(world, "/unreveal"), body);
    expectError(await undo(await signUp()), 404, "POOL_NOT_FOUND");
    expectError(await undo(new Client()), 401, "UNAUTHORIZED");
    const endAt = inHours(500);
    expect((await undo(world.admin, { endAt })).body.pool.endAt).toBe(endAt);
    expect(await snapshot()).toEqual(before);
    expect((await junior.put(at(world, "/guess"), { seniorId: other.member.id })).status).toBe(200);
  });
});

describe("ออกจากบ้านก่อนเริ่ม + บัญชี", () => {
  it("หายจากรายชื่อ ชื่ออวตารว่างให้คนอื่นใช้ · ไม่ล็อกอิน 401 คนนอก 404", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    expectError(await leave(new Client(), world), 401, "UNAUTHORIZED");
    expectError(await leave(await signUp(), world), 404, "POOL_NOT_FOUND");
    const name = senior.member.avatarName;
    await leave(senior, world);
    expect((await members(world.admin, world)).map((m) => m.id)).not.toContain(senior.member.id);
    const next = await tryJoin(await signUp(), world.codes.senior, { avatarName: name, avatarKey: "fox" });
    expect(next.status).toBe(201);
  });

  it("เปลี่ยนรหัสผ่านมีผลกับตัวเองเท่านั้น แม้ส่ง userId คนอื่นมา", async () => {
    const me = await signUp();
    const other = await signUp();
    await me.post("/api/auth/password", {
      currentPassword: "password123",
      newPassword: "brand-new-pass",
      userId: other.user.id,
    });
    const res = await new Client().post("/api/auth/login", { email: other.user.email, password: "password123" });
    expect(res.status).toBe(200);
  });
});
