// ภารกิจ: ขั้นตอน สิทธิ์ แต้ม และการ์ดในห้องพี่↔พี่
import { describe, it, expect, afterAll } from "vitest";
import {
  confirmMissionResponseSchema,
  missionListResponseSchema,
  missionResponseSchema,
} from "../../web/lib/contracts/missions";
import { messagesResponseSchema } from "../../web/lib/contracts/rooms";
import { close, sql } from "./helpers/api.js";
import { expectError, makeWorld, startPool, pairUpIdle } from "./helpers/world.js";

afterAll(close);

async function scene() {
  const world = await makeWorld({ seniors: 2, juniors: 1 });
  const [owner, doer] = world.seniors;
  await pairUpIdle(world, owner, doer, world.admin);
  await startPool(world.id);
  return { world, owner, doer, third: world.admin, junior: world.juniors[0] };
}

async function createMission(s, extra = {}) {
  const res = await s.owner.post(`/api/pools/${s.world.id}/posts`, {
    kind: "MISSION",
    body: "ฝากส่งขนมให้น้องหน่อย",
    mission: { title: "ส่งขนม", tag: "DELIVERY", ...extra },
  });
  expect(res.status).toBe(201);
  return res.body.post.mission.id;
}

const act = (client, missionId, command, body) => client.post(`/api/missions/${missionId}/${command}`, body);
const view = (res) => missionResponseSchema.parse(res.body).mission;

// ทำจนถึง "รอยืนยัน"
async function submitted(s) {
  const id = await createMission(s);
  await act(s.doer, id, "interest");
  await act(s.owner, id, "accept", { doerId: s.doer.member.id });
  expect((await act(s.doer, id, "submit")).status).toBe(200);
  return id;
}

const rooms = async (client, world) => (await client.get(`/api/pools/${world.id}/rooms`)).body.rooms;
const roomMessages = async (client, roomId) =>
  messagesResponseSchema.parse((await client.get(`/api/rooms/${roomId}/messages`)).body).messages;

describe("ขั้นตอนภารกิจ", () => {
  it("สนใจ → เลือก → ทำเสร็จ → ยืนยัน ได้ +25 ทั้งคู่ · ยืนยันซ้ำ 409", async () => {
    const s = await scene();
    const id = await createMission(s);
    expect(view(await act(s.doer, id, "interest"))).toMatchObject({ iAmInterested: true, interestCount: 1, status: "OPEN" });
    const asOwner = (await s.owner.get(`/api/pools/${s.world.id}/missions?view=asked`)).body.missions[0];
    expect(asOwner.candidates.map((c) => c.memberId)).toEqual([s.doer.member.id]);
    const asOther = (await s.third.get(`/api/pools/${s.world.id}/missions`)).body.missions[0];
    expect(asOther).not.toHaveProperty("candidates");

    expect(view(await act(s.owner, id, "accept", { doerId: s.doer.member.id })).status).toBe("ACCEPTED");
    expect(view(await act(s.doer, id, "submit")).status).toBe("SUBMITTED");
    const res = await act(s.owner, id, "confirm");
    const body = confirmMissionResponseSchema.parse(res.body);
    expect(body.mission.status).toBe("CONFIRMED");
    expect(body.karma).toEqual({ giver: { awarded: true, points: 25 }, doer: { awarded: true, points: 25 } });
    expectError(await act(s.owner, id, "confirm"), 409, "MISSION_BAD_STATE");
  });

  it("ยืนยันพร้อมกันสองครั้ง → สำเร็จครั้งเดียว แต้มครั้งเดียว", async () => {
    const s = await scene();
    const id = await submitted(s);
    const results = await Promise.all([act(s.owner, id, "confirm"), act(s.owner, id, "confirm")]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const [row] = await sql("SELECT COUNT(*) AS n FROM karma_events WHERE source_id = ? AND type LIKE 'MISSION%'", [id]);
    expect(row.n).toBe(2);
  });

  it("คนผิดกด → 403 · ผิดจังหวะ → 409 · เลือกคนที่ไม่ได้สนใจ → 409", async () => {
    const s = await scene();
    const id = await createMission(s);
    expectError(await act(s.owner, id, "interest"), 403, "MISSION_FORBIDDEN");
    expectError(await act(s.doer, id, "accept", { doerId: s.doer.member.id }), 403, "MISSION_FORBIDDEN");
    expectError(await act(s.owner, id, "accept", { doerId: s.doer.member.id }), 409, "DOER_NOT_INTERESTED");
    expectError(await act(s.owner, id, "accept", {}), 400, "VALIDATION_ERROR");
    expectError(await act(s.owner, id, "confirm"), 409, "MISSION_BAD_STATE");
    expectError(await act(s.doer, id, "submit"), 403, "MISSION_FORBIDDEN");
  });

  it("ยกเลิก: เจ้าของหรือคนทำ มีผลทันที ย้อนไม่ได้", async () => {
    const s = await scene();
    const first = await createMission(s);
    expectError(await act(s.third, first, "cancel"), 403, "MISSION_FORBIDDEN");
    expect(view(await act(s.owner, first, "cancel"))).toMatchObject({ status: "CANCELLED" });
    expectError(await act(s.doer, first, "interest"), 409, "MISSION_BAD_STATE");

    const second = await submitted(s);
    expect(view(await act(s.doer, second, "cancel")).status).toBe("CANCELLED");
    expectError(await act(s.owner, second, "confirm"), 409, "MISSION_BAD_STATE");
  });

  it("เจ้าของ+คนทำคู่เดิม ได้แต้มภารกิจวันละครั้ง", async () => {
    const s = await scene();
    expect((await act(s.owner, await submitted(s), "confirm")).body.karma.doer.awarded).toBe(true);
    const limited = { awarded: false, points: 0, reason: "PAIR_LIMIT" };
    expect((await act(s.owner, await submitted(s), "confirm")).body.karma).toEqual({ giver: limited, doer: limited });
  });

  it("น้อง / คนบ้านอื่น = 404 ทุก endpoint · นอกช่วงกิจกรรม 409 · รายการ 3 มุมมอง", async () => {
    const s = await scene();
    const id = await createMission(s);
    const other = await scene();
    for (const client of [s.junior, other.owner]) {
      for (const command of ["interest", "submit", "confirm", "cancel"]) {
        expectError(await act(client, id, command), 404, "MISSION_NOT_FOUND");
      }
    }
    expectError(await s.junior.get(`/api/pools/${s.world.id}/missions`), 404, "MISSION_NOT_FOUND");
    expectError(await s.owner.get(`/api/pools/${s.world.id}/missions?view=all`), 400, "VALIDATION_ERROR");

    const list = async (client, v) =>
      missionListResponseSchema.parse((await client.get(`/api/pools/${s.world.id}/missions?view=${v}`)).body).missions
        .length;
    expect([await list(s.owner, "open"), await list(s.owner, "asked"), await list(s.doer, "open")]).toEqual([0, 1, 1]);
    await act(s.doer, id, "interest");
    await act(s.owner, id, "accept", { doerId: s.doer.member.id });
    expect([await list(s.doer, "taken"), await list(s.doer, "open")]).toEqual([1, 0]);

    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [new Date(), s.world.id]);
    expectError(await act(s.doer, id, "submit"), 409, "POOL_NOT_RUNNING");
  });
});

describe("การ์ดภารกิจในห้องพี่↔พี่", () => {
  it("กดสนใจ → เปิดห้องตัวจริง + การ์ดที่เจ้าของกดตอบรับได้ · กดซ้ำไม่เพิ่ม · ไม่ได้แต้มแชท", async () => {
    const s = await scene();
    const id = await createMission(s);
    await Promise.all([act(s.doer, id, "interest"), act(s.doer, id, "interest")]);
    await act(s.doer, id, "interest");

    const [room] = await rooms(s.owner, s.world);
    expect(room).toMatchObject({ type: "DIRECT", counterpart: { memberId: s.doer.member.id } });
    const messages = await roomMessages(s.owner, room.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      kind: "MISSION_CARD",
      body: "สนใจทำภารกิจ: ส่งขนม",
      card: { missionId: id, status: "OPEN", canAccept: true, acceptDoerId: s.doer.member.id },
    });
    expect((await roomMessages(s.doer, room.id))[0].card.canAccept).toBe(false);

    await act(s.owner, id, "accept", { doerId: messages[0].card.acceptDoerId });
    expect((await roomMessages(s.owner, room.id))[0].card).toMatchObject({ status: "ACCEPTED", canAccept: false });
    const [row] = await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = 'MESSAGE'", [
      s.doer.member.id,
    ]);
    expect(row.n).toBe(0);
    for (const client of [s.junior, s.third]) {
      expectError(await client.get(`/api/rooms/${room.id}/messages`), 404, "ROOM_NOT_FOUND");
    }
  });

  it("tag ปลอมตัว: การ์ดไม่มีปุ่มตอบรับ + มีข้อความตาม · ใช้ห้องเดิมถ้ามีแล้ว", async () => {
    const s = await scene();
    const dm = await s.owner.post(`/api/pools/${s.world.id}/dm`, { targetMemberId: s.doer.member.id });
    const id = await createMission(s, { title: "คุยแทน", tag: "IMPERSONATE" });
    await act(s.doer, id, "interest");
    const messages = await roomMessages(s.owner, dm.body.room.id);
    expect(messages.map((m) => [m.kind, m.card?.canAccept])).toEqual([
      ["MISSION_CARD", false],
      ["TEXT", undefined],
    ]);
    expect(messages[1].body).toBe("ขอปลอมตัวคุยกับน้องให้นะ");
  });

  it("เจ้าของออกจากบ้านแล้ว: บันทึกความสนใจ ไม่ส่งการ์ด", async () => {
    const s = await scene();
    const id = await createMission(s);
    await sql("UPDATE pool_members SET status = 'LEFT' WHERE id = ?", [s.owner.member.id]);
    expect(view(await act(s.doer, id, "interest")).iAmInterested).toBe(true);
    expect((await rooms(s.doer, s.world)).filter((r) => r.type === "DIRECT")).toEqual([]);
  });
});
