// เจ้าของ 2026-12-05: คุยกันก่อนเริ่มกิจกรรมได้ · คู่ที่คุยกันแล้ว "ไม่ถูกลบ" เก็บเป็นประวัติอ่านอย่างเดียว
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { close, resetDb, signUp, sql } from "./helpers/api.js";
import { expectError, makeWorld, pair, startPool } from "./helpers/world.js";

beforeAll(resetDb);
afterAll(close);

const at = (world, path = "") => `/api/pools/${world.id}${path}`;
const send = (client, roomId, body, extra = {}) => client.post(`/api/rooms/${roomId}/messages`, { body, ...extra });
const read = async (client, roomId) => (await client.get(`/api/rooms/${roomId}/messages`)).body.messages;
const unpair = (world, pairingId) => world.admin.del(at(world, `/pairings/${pairingId}`));
const leave = (client, world) => client.del(at(world, "/members/me"));
const pairRows = (id) => sql("SELECT ended_at AS endedAt, active_junior_id AS slot FROM pairings WHERE id = ?", [id]);
const roomRows = (id) => sql("SELECT closed_at AS closedAt FROM chat_rooms WHERE id = ?", [id]);
const memberRow = async (client) =>
  (await sql("SELECT status, avatar_name AS avatarName FROM pool_members WHERE id = ?", [client.member.id]))[0];
const karmaCount = async (client) =>
  (await sql("SELECT COUNT(*) AS n FROM karma_events WHERE member_id = ? AND type = 'MESSAGE'", [client.member.id]))[0].n;
const insertGrant = (world, pairingId, impersonator) =>
  sql("INSERT INTO impersonation_grants (pool_id, pairing_id, impersonator_id, requested_at) VALUES (?, ?, ?, ?)", [
    world.id,
    pairingId,
    impersonator.member.id,
    new Date(),
  ]);

// บ้านยังไม่เริ่ม: พี่ 2 คน (a, b) น้อง 1 คน · a คู่กับน้อง
async function upcoming() {
  const world = await makeWorld({ seniors: 2, juniors: 1 });
  const [a, b] = world.seniors;
  const [junior] = world.juniors;
  const pairing = await pair(world, a, junior);
  return { world, a, b, junior, pairing };
}

async function expectKept(s, roomId = s.pairing.roomId, pairingId = s.pairing.id) {
  const [row] = await pairRows(pairingId);
  expect(row.slot).toBeNull();
  expect(row.endedAt).not.toBeNull();
  const [room] = await roomRows(roomId);
  expect(room.closedAt).not.toBeNull();
}
async function expectWiped(pairing) {
  expect(await pairRows(pairing.id)).toEqual([]);
  expect(await roomRows(pairing.roomId)).toEqual([]);
}

describe("คุยก่อนเริ่มกิจกรรม", () => {
  it("ห้องคู่ (รวมกระซิบ) และห้องตัวจริงส่งได้ · ห้องบอก canSend/canWhisper", async () => {
    const s = await upcoming();
    const { room } = (await s.junior.get(`/api/rooms/${s.pairing.roomId}`)).body;
    expect(room).toMatchObject({ closed: false, canSend: true, canWhisper: true });
    expect((await send(s.a, s.pairing.roomId, "สวัสดีน้อง")).status).toBe(201);
    expect((await send(s.junior, s.pairing.roomId, "หวัดดีค่ะ", { isWhisper: true })).status).toBe(201);

    const dm = (await s.a.post(at(s.world, "/dm"), { targetMemberId: s.b.member.id })).body.room;
    expect(dm.canSend).toBe(true);
    expect((await send(s.a, dm.id, "ฝากดูน้องหน่อย")).status).toBe(201);
  });

  it("ก่อนเริ่มไม่ได้แต้ม · เริ่มแล้วได้: กระซิบไม่นับ ไม่เกินวันละ 10", async () => {
    const s = await upcoming();
    await send(s.junior, s.pairing.roomId, "กระซิบ", { isWhisper: true });
    expect(await karmaCount(s.junior)).toBe(0);
    await send(s.junior, s.pairing.roomId, "ก่อนเริ่ม");
    expect(await karmaCount(s.junior)).toBe(0);
    await startPool(s.world.id);
    for (let i = 0; i < 11; i++) await send(s.junior, s.pairing.roomId, `ข้อความ ${i}`);
    expect(await karmaCount(s.junior)).toBe(10);
  });

  it("ขอสวมรอยก่อนเริ่มยังไม่ได้ (ไม่เปลี่ยน)", async () => {
    const s = await upcoming();
    expectError(await s.b.post(at(s.world, "/grants"), { pairingId: s.pairing.id }), 409, "NOT_RUNNING");
  });
});

describe("เลิกคู่ก่อนเริ่ม: มีข้อความ = เก็บประวัติ", () => {
  it("ผู้ดูแลยกเลิกคู่ → คู่จบ ห้องอ่านอย่างเดียว สองฝ่ายยังอ่านได้ สิทธิ์สวมรอยจบ PAIR_CHANGED", async () => {
    const s = await upcoming();
    await send(s.junior, s.pairing.roomId, "จากน้อง");
    await insertGrant(s.world, s.pairing.id, s.b); // ก่อนเริ่มขอผ่าน API ไม่ได้ ใส่ตรงๆ เพื่อเช็กการปิด
    expect((await unpair(s.world, s.pairing.id)).status).toBe(204);

    await expectKept(s);
    for (const client of [s.a, s.junior]) {
      expect((await read(client, s.pairing.roomId)).map((m) => m.body)).toEqual(["จากน้อง"]);
      expectError(await send(client, s.pairing.roomId, "x"), 409, "ROOM_CLOSED");
    }
    const [grant] = await sql("SELECT status, end_reason AS reason FROM impersonation_grants WHERE pairing_id = ?", [
      s.pairing.id,
    ]);
    expect(grant).toEqual({ status: "ENDED", reason: "PAIR_CHANGED" });
    expectError(await unpair(s.world, s.pairing.id), 409, "PAIRING_ENDED");
  });

  it("มีแค่กระซิบก็นับว่าคุยแล้ว · ย้ายน้องไปพี่คนอื่น ห้องเก่ายังอยู่", async () => {
    const s = await upcoming();
    await send(s.a, s.pairing.roomId, "ลับๆ", { isWhisper: true });
    const next = await pair(s.world, s.b, s.junior);
    await expectKept(s);
    expect(next.roomId).not.toBe(s.pairing.roomId);
    expect(await read(s.junior, s.pairing.roomId)).toHaveLength(1);
    // จับกลับคู่เดิมได้ เป็นคู่ใหม่ห้องใหม่
    const again = await pair(s.world, s.a, s.junior);
    expect(again.roomId).not.toBe(s.pairing.roomId);
    await expectWiped(next); // คู่ b ไม่เคยคุยกัน = ลบ
  });

  it("พี่ออกจากบ้าน → ห้องปิด น้องยังเห็นอวตาร · อวตารไม่ถูกปล่อยให้คนอื่น", async () => {
    const s = await upcoming();
    const avatar = s.a.member.avatarName;
    await send(s.a, s.pairing.roomId, "จากพี่");
    expect((await leave(s.a, s.world)).status).toBe(200);

    await expectKept(s);
    const [message] = await read(s.junior, s.pairing.roomId);
    expect(message.sender).toMatchObject({ as: "AVATAR", avatarName: avatar, avatarKey: "fox" });
    expect(await memberRow(s.a)).toMatchObject({ status: "LEFT", avatarName: avatar });
    const taker = await (await signUp()).post("/api/pools/join", {
      code: s.world.codes.senior,
      avatarName: avatar,
      avatarKey: "cat",
    });
    expectError(taker, 409, "AVATAR_NAME_TAKEN");
  });

  it("น้องออกจากบ้าน → ห้องปิด พี่ยังอ่านได้", async () => {
    const s = await upcoming();
    await send(s.junior, s.pairing.roomId, "ลาก่อน");
    expect((await leave(s.junior, s.world)).status).toBe(200);
    await expectKept(s);
    expect(await read(s.a, s.pairing.roomId)).toHaveLength(1);
  });

  it("พี่ที่มีห้องประวัติเก่าอยู่ (ถูกย้ายคู่ไปแล้ว) ออกจากบ้าน อวตารก็ยังเก็บไว้", async () => {
    const s = await upcoming();
    await send(s.a, s.pairing.roomId, "จากพี่");
    await unpair(s.world, s.pairing.id);
    await leave(s.a, s.world);
    expect(await memberRow(s.a)).toMatchObject({ status: "LEFT", avatarName: s.a.member.avatarName });
  });
});

describe("เลิกคู่ก่อนเริ่ม: ไม่มีข้อความ = ลบเหมือนเดิม", () => {
  it("ยกเลิกคู่ / พี่ออก → คู่กับห้องหายไป และอวตารว่างให้คนอื่นใช้", async () => {
    const s = await upcoming();
    expect((await unpair(s.world, s.pairing.id)).status).toBe(204);
    await expectWiped(s.pairing);

    const second = await pair(s.world, s.a, s.junior);
    await leave(s.a, s.world);
    await expectWiped(second);
    expect(await memberRow(s.a)).toEqual({ status: "LEFT", avatarName: null });
  });

  it("สุ่มจับคู่ไม่แตะประวัติเก่า น้องได้คู่ใหม่", async () => {
    const s = await upcoming();
    await send(s.junior, s.pairing.roomId, "ก่อนถูกยกเลิก");
    await unpair(s.world, s.pairing.id);
    const table = (await s.world.admin.post(at(s.world, "/pairings/random"))).body;
    expect(table.pairings).toHaveLength(1);
    await expectKept(s);
    expect(await read(s.junior, s.pairing.roomId)).toHaveLength(1);
  });
});

describe("ส่งข้อความชนกับยกเลิกคู่พอดี", () => {
  it("ส่งสำเร็จ (201) = ข้อความต้องยังอยู่เสมอ · ไม่สำเร็จ = 404 หรือ 409 · ไม่มี 500", async () => {
    const s = await upcoming();
    let pairing = s.pairing;
    for (let round = 0; round < 25; round++) {
      const [sent, removed] = await Promise.all([send(s.junior, pairing.roomId, "แทรก"), unpair(s.world, pairing.id)]);
      expect(removed.status).toBe(204);
      const kept = await sql("SELECT id FROM messages WHERE room_id = ?", [pairing.roomId]);
      if (sent.status === 201) {
        expect(kept).toHaveLength(1);
        expect((await roomRows(pairing.roomId))[0].closedAt).not.toBeNull();
      } else {
        expect([404, 409]).toContain(sent.status);
        expect(kept).toHaveLength(0);
      }
      pairing = await pair(s.world, s.a, s.junior);
    }
  }, 30000);

  it("ส่งชนกับพี่กดออกจากบ้าน ก็ไม่มี 500", async () => {
    for (let round = 0; round < 8; round++) {
      const s = await upcoming();
      const [sent, left] = await Promise.all([send(s.junior, s.pairing.roomId, "อย่าเพิ่งไป"), leave(s.a, s.world)]);
      expect(left.status).toBe(200);
      expect([201, 404, 409]).toContain(sent.status);
      const kept = await sql("SELECT id FROM messages WHERE room_id = ?", [s.pairing.roomId]);
      expect(kept).toHaveLength(sent.status === 201 ? 1 : 0);
    }
  }, 30000);
});
