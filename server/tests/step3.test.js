// เจ้าของ 2026-12-05 (~01:15): ผู้ดูแลคนสุดท้ายออกได้หลังจบ · คนโดนเตะกลับได้ · ผู้สังเกตการณ์โพสต์/แชทได้
// ข้อความก่อนเริ่มไม่ได้แต้ม · หน้าเฉลยแบบเรียงคู่
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, join, makeWorld, pair, setTimes, startPool } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const leave = (client, world) => client.del(at(world, "/members/me"));
const detail = async (client, world) => (await client.get(at(world))).body;
const send = (client, roomId, body = "ข้อความ", extra = {}) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const dm = (client, world, target) => client.post(at(world, "/dm"), { targetMemberId: target.member.id });
const post = (client, world, extra = {}) => client.post(at(world, "/posts"), { kind: "NORMAL", body: "สวัสดี", ...extra });
const missionPost = (client, world) => post(client, world, { kind: "MISSION", mission: { title: "ส่งขนม", tag: "DELIVERY" } });
const earned = async (client) =>
  (await sql("SELECT type FROM karma_events WHERE member_id = ? ORDER BY id", [client.member.id])).map((r) => r.type);
const reveal = (world) => world.admin.post(at(world, "/reveal"), { confirmName: "บ้านทดสอบ" });

describe("ผู้ดูแลคนสุดท้ายออกหลังจบกิจกรรม", () => {
  it("ก่อนจบยังออกไม่ได้ · หลังกดเฉลยออกได้ และยังขึ้นเป็นผู้ดูแล แต่ไม่มีอำนาจ", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    expectError(await leave(world.admin, world), 409, "LAST_ADMIN");
    await startPool(world.id);
    expectError(await leave(world.admin, world), 409, "LAST_ADMIN");
    expect((await detail(senior, world)).admins).toEqual([
      expect.objectContaining({ memberId: world.admin.member.id, left: false }),
    ]);

    await reveal(world);
    expect((await leave(world.admin, world)).status).toBe(200);
    expect((await detail(senior, world)).admins).toEqual([
      {
        memberId: world.admin.member.id,
        realName: world.admin.user.realName,
        nickname: world.admin.user.nickname,
        photoKey: null,
        left: true,
      },
    ]);
    expectError(await world.admin.get(at(world)), 404, "POOL_NOT_FOUND");
    expectError(await world.admin.post(at(world, "/unreveal")), 404, "POOL_NOT_FOUND");
  });

  it("จบเพราะหมดเวลาก็ออกได้ · ผู้ดูแลสองคนออกได้ทั้งคู่ ยังอยู่ในรายชื่อทั้งคู่", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [second, watcher] = world.seniors;
    await world.admin.patch(at(world, `/members/${second.member.id}`), { isAdmin: true });
    await setTimes(world.id, -48, -1);
    expect((await leave(world.admin, world)).status).toBe(200);
    expect((await leave(second, world)).status).toBe(200);
    expect((await detail(watcher, world)).admins.map((a) => [a.memberId, a.left])).toEqual([
      [world.admin.member.id, true],
      [second.member.id, true],
    ]);
  });

  it("ออกก่อนจบ = ไม่ใช่ผู้ดูแลแล้ว ไม่อยู่ในรายชื่อ", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [second] = world.seniors;
    await world.admin.patch(at(world, `/members/${second.member.id}`), { isAdmin: true });
    await leave(second, world);
    expect((await detail(world.admin, world)).admins.map((a) => a.memberId)).toEqual([world.admin.member.id]);
  });
});

describe("คนโดนเตะกลับเข้าได้", () => {
  it("เข้าด้วยรหัสได้เหมือนคนที่ออกเอง ไม่เป็นผู้ดูแล", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [target] = world.seniors;
    await world.admin.patch(at(world, `/members/${target.member.id}`), { isAdmin: true });
    await world.admin.del(at(world, `/members/${target.member.id}`));
    await join(world.id, world.codes.junior, target);
    expect(target.member).toMatchObject({ role: "JUNIOR", isAdmin: false });
  });
});

// พี่ busy กับน้อง paired · พี่ idle และน้อง waiting ไม่มีคู่ · watcher = กล่องผู้สังเกตการณ์ (เดิมเป็นน้อง)
async function playing() {
  const world = await makeWorld({ seniors: 2, juniors: 3 });
  const [idle, busy] = world.seniors;
  const [paired, waiting, watcher] = world.juniors;
  const pairing = await pair(world, busy, paired);
  await watcher.post(at(world, "/members/me/move"), { to: "OBSERVER" });
  await startPool(world.id);
  return { world, idle, busy, paired, waiting, watcher, pairing };
}

describe("ผู้สังเกตการณ์: โพสต์และแชทตัวจริงได้", () => {
  it("โพสต์ธรรมดาได้และได้แต้ม · ภารกิจยังไม่ได้ทุกอย่าง", async () => {
    const s = await playing();
    const missionId = (await missionPost(s.busy, s.world)).body.post.mission.id;
    for (const client of [s.idle, s.waiting, s.watcher]) {
      expect((await post(client, s.world)).status).toBe(201);
      expect(await earned(client)).toEqual(["POST"]);
      expectError(await missionPost(client, s.world), 403, "CANNOT_POST");
      expectError(await client.post(`/api/missions/${missionId}/interest`), 404, "MISSION_NOT_FOUND");
      const karma = (await client.get(at(s.world, "/karma/me"))).body;
      expect([karma.total, Object.keys(karma.today)]).toEqual([2, ["MESSAGE", "POST"]]);
      expectError(await client.get(at(s.world, "/hints")), 403, "NO_HINTS_FOR_OBSERVER");
    }
  });

  it("แชทตัวจริงได้ตามกติกาบทบาทเดิม · ส่งหากันได้ ได้แต้มข้อความ · ไม่มีกระซิบ", async () => {
    const s = await playing();
    // บทบาทเดิมน้อง ทักพี่ได้ · บทบาทเดิมพี่ เริ่มทักน้องไม่ได้
    const fromWatcher = await dm(s.watcher, s.world, s.busy);
    expect(fromWatcher.status).toBe(201);
    expect(fromWatcher.body.room).toMatchObject({ canSend: true, canWhisper: false });
    expectError(await dm(s.idle, s.world, s.waiting), 403, "DM_NOT_ALLOWED");
    expectError(await dm(s.busy, s.world, s.waiting), 403, "DM_NOT_ALLOWED");
    const toIdle = await dm(s.busy, s.world, s.idle);
    expect(toIdle.status).toBe(201);

    const roomId = toIdle.body.room.id;
    expect((await send(s.busy, roomId)).status).toBe(201);
    expect((await send(s.idle, roomId)).status).toBe(201);
    expect((await s.idle.get(at(s.world, "/rooms"))).body.rooms.map((r) => r.id)).toEqual([roomId]);
    expect(await earned(s.idle)).toEqual(["MESSAGE"]);
    expectError(await send(s.idle, roomId, "x", { isWhisper: true }), 403, "WHISPER_NOT_ALLOWED");
    // พี่ตอบห้องที่น้องเปิดไว้ได้
    expect((await send(s.busy, fromWatcher.body.room.id)).status).toBe(201);
  });

  it("ไม่เป็นเป้า: น้องทายพี่ที่ไม่มีคู่ไม่ได้ · รายชื่อบอก effectiveRole ให้หน้าเว็บกรอง · สวมรอยไม่ได้", async () => {
    const s = await playing();
    const guess = (client) => s.paired.put(at(s.world, "/guess"), { seniorId: client.member.id });
    expectError(await guess(s.idle), 400, "NOT_A_SENIOR");
    expect((await guess(s.busy)).status).toBe(200);
    const { members } = (await s.paired.get(at(s.world, "/members?role=SENIOR"))).body;
    const roles = Object.fromEntries(members.map((m) => [m.id, m.effectiveRole]));
    expect([roles[s.busy.member.id], roles[s.idle.member.id]]).toEqual(["SENIOR", "OBSERVER"]);
    const one = (await s.paired.get(at(s.world, `/members/${s.idle.member.id}`))).body.member;
    expect(one).toMatchObject({ role: "SENIOR", effectiveRole: "OBSERVER" });
    expectError(await s.idle.post(at(s.world, "/grants"), { pairingId: s.pairing.id }), 403, "SENIOR_ONLY");
  });

  it("กระดานอันดับ: พี่ไม่มีคู่ยังอยู่ในตาราง · คนในกล่องผู้สังเกตการณ์ไม่อยู่", async () => {
    const s = await playing();
    await post(s.idle, s.world);
    await post(s.watcher, s.world);
    const board = (await s.watcher.get(at(s.world, "/leaderboard"))).body;
    expect(board.me).toBeNull();
    expect(board.top.map((row) => row.member.memberId)).not.toContain(s.watcher.member.id);
    expect(board.top.find((row) => row.member.memberId === s.idle.member.id).score).toBe(2);
  });
});

describe("ก่อนเริ่มกิจกรรม", () => {
  it("ส่งข้อความได้แต่ไม่ได้แต้ม", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    expect((await send(junior, pairing.roomId)).status).toBe(201);
    expect((await send(senior, pairing.roomId)).status).toBe(201);
    expect([await earned(senior), await earned(junior)]).toEqual([[], []]);
  });
});

describe("ผลเฉลยแบบเรียงคู่", () => {
  it("แต่ละคู่มีข้อมูลครบ: พี่ (ตัวจริง+อวตาร) น้อง คำทาย ถูก/ผิด · ไม่ได้ทาย = null", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 2 });
    const [a, b] = world.seniors;
    const [j1, j2] = world.juniors;
    await pair(world, a, j1);
    await pair(world, b, j2);
    await startPool(world.id);
    await j1.put(at(world, "/guess"), { seniorId: a.member.id });
    await reveal(world);
    const viewer = await signUp();
    expectError(await viewer.get(at(world, "/reveal")), 404, "POOL_NOT_FOUND");

    const { pairs } = (await j2.get(at(world, "/reveal"))).body;
    const person = ["memberId", "nickname", "photoKey", "realName"];
    for (const row of pairs) {
      expect(Object.keys(row.senior).sort()).toEqual([...person, "avatarKey", "avatarName"].sort());
      expect(Object.keys(row.junior).sort()).toEqual(person);
    }
    expect(pairs.map((p) => p.guess && [p.guess.guessed.memberId, p.guess.correct])).toEqual([[a.member.id, true], null]);
  });
});
