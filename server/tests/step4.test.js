// เจ้าของ 2026-12-05 (~01:55): พี่เริ่มทักน้องได้ · หน้าข้อมูลบ้านเห็นคนที่ออกไป · ห้องตัวจริงบอกสิทธิ์อีกฝ่าย (ซ่อนกระเป๋าภารกิจ)
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp } from "./helpers/api.js";
import { expectError, makeWorld, pair, startPool, pairUpIdle } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const dm = (client, world, target) => client.post(at(world, "/dm"), { targetMemberId: target.member.id });
const move = (world, target, to) => world.admin.post(at(world, `/members/${target.member.id}/move`), { to });
const reveal = (world) => world.admin.post(at(world, "/reveal"), { confirmName: "บ้านทดสอบ" });
const members = async (client, world, query = "") => (await client.get(at(world, `/members${query}`))).body.members;
const rowOf = (list, client) => list.find((m) => m.id === client.member.id);

describe("พี่เริ่มทักน้องได้", () => {
  it("พี่และผู้สังเกตการณ์ (เดิมเป็นพี่) เปิดห้องกับน้องได้ · คุยสองทาง ไม่มีกระซิบ · ทักตัวเองยังไม่ได้", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [senior, watcher] = world.seniors;
    const [junior] = world.juniors;
    await move(world, watcher, "OBSERVER");
    await startPool(world.id);

    for (const client of [senior, watcher]) {
      const res = await dm(client, world, junior);
      expect(res.status).toBe(201);
      expect(res.body.room).toMatchObject({ type: "DIRECT", counterpartRole: "JUNIOR", canSend: true, canWhisper: false });
      const roomId = res.body.room.id;
      expect((await client.post(`/api/rooms/${roomId}/messages`, { body: "สวัสดีน้อง" })).status).toBe(201);
      expect((await junior.post(`/api/rooms/${roomId}/messages`, { body: "สวัสดีพี่" })).status).toBe(201);
      expect((await dm(junior, world, client)).status).toBe(200); // ห้องเดียวกัน
    }
    expectError(await dm(senior, world, senior), 403, "DM_NOT_ALLOWED");
  });
});

describe("GET /members?includeLeft=true", () => {
  // พี่ stay อยู่ต่อ · พี่ quit ออกเอง · พี่ kicked โดนเตะ · น้อง 2 คน (คนหนึ่งออก)
  async function scene() {
    const world = await makeWorld({ seniors: 3, juniors: 2 });
    const [stay, quit, kicked] = world.seniors;
    const [junior, gone] = world.juniors;
    await pair(world, stay, junior);
    await startPool(world.id);
    await quit.del(at(world, "/members/me"));
    await world.admin.del(at(world, `/members/${kicked.member.id}`));
    await gone.del(at(world, "/members/me"));
    return { world, stay, quit, kicked, junior, gone };
  }
  const ids = (list) => list.map((m) => m.id);

  it("ไม่ส่งพารามิเตอร์ = เหมือนเดิม · ส่งแล้วได้คนที่ออก/โดนเตะ พร้อม left และไม่มีสิทธิ์อะไร", async () => {
    const s = await scene();
    const plain = await members(s.junior, s.world);
    expect(ids(plain)).toEqual(ids([s.world.admin, s.stay, s.junior].map((c) => c.member)));
    expect(plain.every((m) => !("left" in m))).toBe(true);
    expect(await members(s.junior, s.world, "?includeLeft=false")).toEqual(plain);

    const all = await members(s.junior, s.world, "?includeLeft=true");
    expect(all.map((m) => [m.id, m.left])).toEqual(
      [
        [s.world.admin, false],
        [s.stay, false],
        [s.quit, true],
        [s.kicked, true],
        [s.junior, false],
        [s.gone, true],
      ].map(([c, left]) => [c.member.id, left]),
    );
    expect(rowOf(all, s.quit)).toMatchObject({ role: "SENIOR", effectiveRole: "OBSERVER", isAdmin: false });
    expect(rowOf(all, s.quit)).not.toHaveProperty("kicked");

    const seniorsOnly = await members(s.junior, s.world, "?role=SENIOR&includeLeft=true");
    expect(ids(seniorsOnly)).toEqual(ids([s.world.admin, s.stay, s.quit, s.kicked].map((c) => c.member)));
    expectError(await s.junior.get(at(s.world, "/members?includeLeft=yes")), 400, "VALIDATION_ERROR");
    expectError(await (await signUp()).get(at(s.world, "/members?includeLeft=true")), 404, "POOL_NOT_FOUND");
    expectError(await s.quit.get(at(s.world, "/members?includeLeft=true")), 404, "POOL_NOT_FOUND");
  });

  it("กติกาความลับเดิม: น้องไม่เห็นอวตารของพี่ที่ออกไปจนกว่าจะเฉลย · พี่ด้วยกันเห็น", async () => {
    const s = await scene();
    const seen = async (viewer) => rowOf(await members(viewer, s.world, "?includeLeft=true"), s.quit);
    expect(await seen(s.junior)).toMatchObject({ avatarName: null, avatarKey: null });
    expect(await seen(s.stay)).toMatchObject({ avatarName: s.quit.member.avatarName, avatarKey: "fox" });
    await reveal(s.world);
    expect(await seen(s.junior)).toMatchObject({ avatarName: s.quit.member.avatarName });
  });

  it("ผู้ดูแลที่ออกหลังจบ ยังขึ้นเป็นผู้ดูแล + left", async () => {
    const s = await scene();
    await reveal(s.world);
    await s.world.admin.del(at(s.world, "/members/me"));
    expect(rowOf(await members(s.stay, s.world, "?includeLeft=true"), s.world.admin)).toMatchObject({
      isAdmin: true,
      left: true,
    });
  });
});

describe("ห้องตัวจริงบอกสิทธิ์ตอนนี้ของอีกฝ่าย", () => {
  const counterpart = async (client, roomId) => (await client.get(`/api/rooms/${roomId}`)).body.room.counterpart;

  it("ก่อนเริ่ม = บทบาท · เริ่มแล้วไม่มีคู่/อยู่กล่องผู้สังเกตการณ์ = OBSERVER (ทั้งรายการห้องและหัวห้อง)", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    const roomId = (await dm(a, world, b)).body.room.id;
    expect(await counterpart(a, roomId)).toMatchObject({ as: "MEMBER", effectiveRole: "SENIOR" });

    await pair(world, a, junior);
    await startPool(world.id);
    expect((await counterpart(a, roomId)).effectiveRole).toBe("OBSERVER"); // b ไม่มีคู่
    expect((await counterpart(b, roomId)).effectiveRole).toBe("SENIOR");
    const [listed] = (await a.get(at(world, "/rooms"))).body.rooms.filter((r) => r.id === roomId);
    expect(listed.counterpart.effectiveRole).toBe("OBSERVER");
    expect((await dm(a, world, junior)).body.room.counterpart.effectiveRole).toBe("JUNIOR");
  });

  it("การ์ดภารกิจ: ปุ่มตอบรับหายเมื่อฝ่ายใดฝ่ายหนึ่งไม่มีสิทธิ์พี่แล้ว", async () => {
    const world = await makeWorld({ seniors: 2 });
    const [owner, doer] = world.seniors;
    await pairUpIdle(world, owner, doer);
    await startPool(world.id);
    const created = await owner.post(at(world, "/posts"), {
      kind: "MISSION",
      body: "ฝากส่งขนม",
      mission: { title: "ส่งขนม", tag: "DELIVERY" },
    });
    await doer.post(`/api/missions/${created.body.post.mission.id}/interest`);
    const [room] = (await owner.get(at(world, "/rooms"))).body.rooms.filter((r) => r.type === "DIRECT");
    const card = async () => (await owner.get(`/api/rooms/${room.id}/messages`)).body.messages[0].card;
    expect((await card()).canAccept).toBe(true);

    await move(world, doer, "UNPAIRED");
    expect((await card()).canAccept).toBe(false);
    await pairUpIdle(world, doer);
    expect((await card()).canAccept).toBe(true);
    await move(world, owner, "UNPAIRED");
    expect((await card()).canAccept).toBe(false);
  });
});
