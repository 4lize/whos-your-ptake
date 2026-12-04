// บ้าน สมาชิก อวตาร ผู้ดูแล ออกจากบ้าน
import { describe, it, expect, afterAll } from "vitest";
import {
  createPoolResponseSchema,
  joinPoolResponseSchema,
  memberProfileResponseSchema,
  memberViewSchema,
  myPoolItemSchema,
  poolDetailResponseSchema,
  regenerateCodeResponseSchema,
  updateMemberResponseSchema,
  updatePoolResponseSchema,
} from "../../web/lib/contracts/pools";
import { close, signUp, sql } from "./helpers/api.js";
import { expectError, inHours, joinJunior, joinSenior, makeWorld, pair, startPool } from "./helpers/world.js";

afterAll(close);

describe("สร้างบ้าน + ดูบ้าน", () => {
  it("ผู้สร้างเป็นพี่ + ผู้ดูแล ได้รหัส 2 ชุด", async () => {
    const me = await signUp();
    const res = await me.post("/api/pools", { name: " บ้านติ๊ด ", startAt: inHours(1), endAt: inHours(50) });
    expect(res.status).toBe(201);
    const body = createPoolResponseSchema.parse(res.body);
    expect(body.pool).toMatchObject({ name: "บ้านติ๊ด", description: "", phase: "UPCOMING", revealedAt: null });
    expect(body.member).toMatchObject({ role: "SENIOR", isAdmin: true, avatarName: null });
    expect(body.needsAvatar).toBe(true);
    expect(body.codes.senior).toMatch(/^[A-Z2-9]{8}$/);
    expect(body.codes.junior).not.toBe(body.codes.senior);

    const list = await me.get("/api/pools");
    expect(list.body.pools.map((p) => myPoolItemSchema.parse(p).pool.id)).toEqual([body.pool.id]);
    const detail = poolDetailResponseSchema.parse((await me.get(`/api/pools/${body.pool.id}`)).body);
    expect(detail.codes).toEqual(body.codes);
  });

  it("วันผิด → 400", async () => {
    const me = await signUp();
    const wrongOrder = await me.post("/api/pools", { name: "x", startAt: inHours(10), endAt: inHours(5) });
    expectError(wrongOrder, 400, "VALIDATION_ERROR");
    expect(wrongOrder.body.error.details).toEqual([{ path: "endAt", message: "เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด" }]);
    expectError(await me.post("/api/pools", { name: "x", startAt: inHours(-10), endAt: inHours(-5) }), 400, "END_IN_PAST");
    expectError(await me.post("/api/pools", { name: "x", startAt: "พรุ่งนี้", endAt: inHours(5) }), 400, "VALIDATION_ERROR");
  });

  it("คนนอก → 404 (ไม่ใช่ 403) · id ไม่ใช่ตัวเลข → 404 · สมาชิกธรรมดาไม่เห็นรหัส", async () => {
    const world = await makeWorld();
    const outsider = await signUp();
    for (const path of ["", "/members", "/pairings", "/rooms"]) {
      expectError(await outsider.get(`/api/pools/${world.id}${path}`), 404, "POOL_NOT_FOUND");
    }
    expectError(await outsider.get("/api/pools/abc"), 404, "NOT_FOUND");
    const detail = await world.juniors[0].get(`/api/pools/${world.id}`);
    expect(detail.body).not.toHaveProperty("codes");
    expect(poolDetailResponseSchema.parse(detail.body).needsAvatar).toBe(false);
  });
});

describe("เข้าบ้านด้วยรหัส", () => {
  it("พี่ต้องมีอวตาร · น้องส่งอวตารมาก็ถูกเมิน · รหัสพิมพ์เล็ก/ขีดได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const user = await signUp();
    expectError(await user.post("/api/pools/join", { code: world.codes.senior }), 400, "AVATAR_REQUIRED");
    const messy = `${world.codes.junior.slice(0, 4)}-${world.codes.junior.slice(4)}`.toLowerCase();
    const res = await user.post("/api/pools/join", { code: messy, avatarName: "แอบ", avatarKey: "cat" });
    expect(res.status).toBe(201);
    expect(joinPoolResponseSchema.parse(res.body).member).toMatchObject({ role: "JUNIOR", avatarName: null });
    expectError(await user.post("/api/pools/join", { code: world.codes.junior }), 409, "ALREADY_MEMBER");
    expectError(await user.post("/api/pools/join", { code: "ZZZZZZZZ" }), 404, "INVALID_CODE");
  });

  it("ชื่ออวตารซ้ำ หรือตรงชื่อจริง/ชื่อเล่น (รวมของตัวเอง) → 409 และยังไม่เป็นสมาชิก", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 1 });
    await world.admin.patch(`/api/pools/${world.id}/members/me`, { avatarName: "จิ้งจอก", avatarKey: "fox" });
    const user = await signUp({ nickname: "บอส" });
    const tryName = (avatarName) =>
      user.post("/api/pools/join", { code: world.codes.senior, avatarName, avatarKey: "cat" });
    expectError(await tryName("จิ้งจอก"), 409, "AVATAR_NAME_TAKEN");
    expectError(await tryName("บอส"), 409, "AVATAR_NAME_REVEALS");
    expectError(await tryName(world.juniors[0].user.nickname.toUpperCase()), 409, "AVATAR_NAME_REVEALS");
    expectError(await user.get(`/api/pools/${world.id}`), 404, "POOL_NOT_FOUND");
    expect((await tryName("แมว")).status).toBe(201);
  });

  it("บ้านเฉลยแล้วเข้าไม่ได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    expectError(await (await signUp()).post("/api/pools/join", { code: world.codes.junior }), 409, "POOL_REVEALED");
  });

  it("คนที่ออกไปแล้วกลับเข้ามาได้ · ชื่ออวตารชนของคนอื่น → AVATAR_NAME_TAKEN (ไม่ใช่ ALREADY_MEMBER)", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 0 });
    const [leaver, stayer] = world.seniors;
    expect((await leaver.del(`/api/pools/${world.id}/members/me`)).body).toEqual({ ok: true });
    const back = (avatarName) =>
      leaver.post("/api/pools/join", { code: world.codes.senior, avatarName, avatarKey: "cat" });

    expectError(await back(stayer.member.avatarName), 409, "AVATAR_NAME_TAKEN");
    expectError(await leaver.get(`/api/pools/${world.id}`), 404, "POOL_NOT_FOUND");
    const res = await back("กลับมาแล้ว");
    expect(res.status).toBe(201);
    expect(res.body.member).toMatchObject({ id: leaver.member.id, avatarName: "กลับมาแล้ว", isAdmin: false });
  });
});

describe("ตั้งค่าบ้าน", () => {
  it("ผู้ดูแลแก้ได้ · สมาชิกธรรมดา 403 · เริ่มแล้วแก้เวลาเริ่มไม่ได้", async () => {
    const world = await makeWorld();
    const path = `/api/pools/${world.id}`;
    expectError(await world.seniors[0].patch(path, { name: "ใหม่" }), 403, "ADMIN_ONLY");
    const res = await world.admin.patch(path, { name: "ชื่อใหม่", endAt: inHours(500) });
    expect(updatePoolResponseSchema.parse(res.body).pool.name).toBe("ชื่อใหม่");
    expectError(await world.admin.patch(path, { startAt: inHours(600) }), 400, "BAD_DATES");

    await startPool(world.id);
    expectError(await world.admin.patch(path, { startAt: inHours(5) }), 409, "POOL_STARTED");
    expectError(await world.admin.patch(path, { endAt: inHours(-1) }), 400, "END_IN_PAST");
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    expectError(await world.admin.patch(path, { endAt: inHours(900) }), 409, "POOL_REVEALED");
    expect((await world.admin.patch(path, { description: "แก้คำอธิบายได้" })).status).toBe(200);
  });

  it("ออกรหัสใหม่ → รหัสเก่าใช้ไม่ได้", async () => {
    const world = await makeWorld({ seniors: 0, juniors: 0 });
    const res = await world.admin.post(`/api/pools/${world.id}/codes/regenerate`, { role: "JUNIOR" });
    const { codes } = regenerateCodeResponseSchema.parse(res.body);
    expect(codes.junior).not.toBe(world.codes.junior);
    expect(codes.senior).toBe(world.codes.senior);
    const user = await signUp();
    expectError(await user.post("/api/pools/join", { code: world.codes.junior }), 404, "INVALID_CODE");
    expect((await user.post("/api/pools/join", { code: codes.junior })).status).toBe(201);
  });
});

describe("การมองเห็นสมาชิก", () => {
  it("น้องไม่เห็นอวตารพี่ก่อนเฉลย (หลังเฉลยเห็น) · พี่ด้วยกันเห็น", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 1 });
    const seniorId = world.seniors[0].member.id;
    const find = async (viewer) => {
      const res = await viewer.get(`/api/pools/${world.id}/members?role=SENIOR`);
      return res.body.members.map((m) => memberViewSchema.parse(m)).find((m) => m.id === seniorId);
    };
    expect(await find(world.juniors[0])).toMatchObject({ avatarName: null, avatarKey: null });
    expect((await find(world.admin)).avatarKey).toBe("fox");
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    expect((await find(world.juniors[0])).avatarKey).toBe("fox");
    expectError(await world.admin.get(`/api/pools/${world.id}/members?role=BOSS`), 400, "VALIDATION_ERROR");
  });

  it("โปรไฟล์: น้องดูคะแนนพี่ก่อนเฉลยไม่ได้ · พี่ดูคะแนนน้องได้", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const profile = async (viewer, target) =>
      memberProfileResponseSchema.parse((await viewer.get(`/api/pools/${world.id}/members/${target.member.id}`)).body);
    expect(await profile(junior, senior)).toMatchObject({ score: null, hidden: true });
    expect(await profile(senior, junior)).toMatchObject({ score: 0, hidden: false });
    expectError(await junior.get(`/api/pools/${world.id}/members/999999`), 404, "MEMBER_NOT_FOUND");
  });

  it("น้องถามว่าพี่คนไหนดูแลใครไม่ได้ก่อนเฉลย", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    await pair(world, senior, junior);
    const path = `/api/pools/${world.id}/members/${senior.member.id}/juniors`;
    expectError(await junior.get(path), 403, "NOT_ALLOWED");
    const res = await world.admin.get(path);
    expect(res.body.juniors.map((j) => j.junior.id)).toEqual([junior.member.id]);
    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), world.id]);
    expect((await junior.get(path)).status).toBe(200);
  });
});

describe("ผู้ดูแลบ้าน", () => {
  it("น้องเป็นผู้ดูแลไม่ได้ · ต้องเหลืออย่างน้อย 1 คน · ส่งช่องอื่นถูกปฏิเสธ", async () => {
    const world = await makeWorld();
    const url = (client) => `/api/pools/${world.id}/members/${client.member.id}`;
    const [senior] = world.seniors;
    expectError(await world.admin.patch(url(world.juniors[0]), { isAdmin: true }), 409, "JUNIOR_ADMIN");
    expectError(await world.admin.patch(url(world.admin), { isAdmin: false }), 409, "LAST_ADMIN");
    expectError(await world.admin.patch(url(senior), { isAdmin: true, role: "JUNIOR" }), 400, "VALIDATION_ERROR");
    expectError(await senior.patch(url(senior), { isAdmin: true }), 403, "ADMIN_ONLY");

    const res = await world.admin.patch(url(senior), { isAdmin: true });
    expect(updateMemberResponseSchema.parse(res.body).member.isAdmin).toBe(true);
    expect((await world.admin.patch(url(world.admin), { isAdmin: false })).body.member.isAdmin).toBe(false);
  });

  it("แอดมินสองคนถอดกันพร้อมกัน → เหลืออย่างน้อย 1 คนเสมอ", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    await world.admin.patch(`/api/pools/${world.id}/members/${senior.member.id}`, { isAdmin: true });
    await Promise.all([
      world.admin.del(`/api/pools/${world.id}/members/me`),
      senior.del(`/api/pools/${world.id}/members/me`),
    ]);
    const [row] = await sql(
      "SELECT COUNT(*) AS n FROM pool_members WHERE pool_id = ? AND is_admin AND status = 'ACTIVE'",
      [world.id],
    );
    expect(row.n).toBe(1);
  });
});

describe("ออกจากบ้าน", () => {
  it("ผู้ดูแลคนสุดท้ายออกไม่ได้", async () => {
    const world = await makeWorld();
    expectError(await world.admin.del(`/api/pools/${world.id}/members/me`), 409, "LAST_ADMIN");
  });

  it("ก่อนเริ่ม: ออกได้ คู่และห้องถูกลบ · หลังเริ่ม: มีคู่อยู่ออกไม่ได้", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 2 });
    const [senior] = world.seniors;
    const [first, second] = world.juniors;
    const pairing = await pair(world, senior, first);
    expect((await first.del(`/api/pools/${world.id}/members/me`)).status).toBe(200);
    expect(await sql("SELECT id FROM chat_rooms WHERE id = ?", [pairing.roomId])).toEqual([]);
    expectError(await first.get(`/api/pools/${world.id}`), 404, "POOL_NOT_FOUND");

    await pair(world, senior, second);
    await startPool(world.id);
    expectError(await second.del(`/api/pools/${world.id}/members/me`), 409, "PAIRED");
    expectError(await senior.del(`/api/pools/${world.id}/members/me`), 409, "PAIRED");
    await joinSenior(world, first); // กลับเข้ามาเป็นพี่ได้
    expect((await first.get(`/api/pools/${world.id}`)).body.member.role).toBe("SENIOR");
  });

  it("น้องที่ออกไปแล้วเข้าใหม่ด้วยรหัสน้องได้ แถวเดิม", async () => {
    const world = await makeWorld();
    const [junior] = world.juniors;
    const id = junior.member.id;
    await junior.del(`/api/pools/${world.id}/members/me`);
    await joinJunior(world, junior);
    expect(junior.member.id).toBe(id);
  });
});

describe("แก้อวตารของตัวเอง", () => {
  it("พี่แก้ได้ · น้องไม่มีอวตาร · ชื่อซ้ำ/เฉลยตัวจริง → 409", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 1 });
    const url = `/api/pools/${world.id}/members/me`;
    const [senior] = world.seniors;
    const change = (client, avatarName) => client.patch(url, { avatarName, avatarKey: "owl" });

    const res = await change(world.admin, "นกฮูก");
    expect(res.status).toBe(200);
    expect(joinPoolResponseSchema.shape.member.parse(res.body.member)).toMatchObject({ avatarName: "นกฮูก", avatarKey: "owl" });
    expect((await change(world.admin, "นกฮูก")).status).toBe(200); // บันทึกชื่อเดิมของตัวเองได้
    expectError(await change(senior, "นกฮูก"), 409, "AVATAR_NAME_TAKEN");
    expectError(await change(senior, world.juniors[0].user.nickname), 409, "AVATAR_NAME_REVEALS");
    expectError(await change(world.juniors[0], "แอบ"), 403, "SENIOR_ONLY");
    expectError(await senior.patch(url, { avatarName: "x", avatarKey: "../x" }), 400, "VALIDATION_ERROR");
  });
});
