// จับคู่: มือ / สุ่ม / ย้าย / ยกเลิก
import { describe, it, expect, afterAll } from "vitest";
import { pairManuallyResponseSchema, pairingTableSchema } from "../../web/lib/contracts/pairings";
import { close, sql } from "./helpers/api.js";
import { expectError, makeWorld, pair, startPool } from "./helpers/world.js";

afterAll(close);

const table = async (client, world) =>
  pairingTableSchema.parse((await client.get(`/api/pools/${world.id}/pairings`)).body);
const post = (world, senior, junior, client = world.admin) =>
  client.post(`/api/pools/${world.id}/pairings`, { seniorId: senior.member.id, juniorId: junior.member.id });

describe("ตารางคู่ + จับด้วยมือ", () => {
  it("ตารางเห็นเฉพาะผู้ดูแลจนกว่าจะเฉลย", async () => {
    const world = await makeWorld();
    expectError(await world.seniors[0].get(`/api/pools/${world.id}/pairings`), 403, "PAIRING_HIDDEN");
    const t = await table(world.admin, world);
    expect(t.pairings).toEqual([]);
    expect(t.unpairedSeniors).toHaveLength(2);
    expect(t.unpairedJuniors).toHaveLength(1);
    await sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
    expect((await world.juniors[0].get(`/api/pools/${world.id}/pairings`)).status).toBe(200);
  });

  it("จับคู่ได้ห้องคู่ · จับซ้ำ/สลับบทบาท/คนไม่มีจริง/ไม่ใช่แอดมิน → ปฏิเสธ", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const res = await post(world, senior, junior);
    expect(res.status).toBe(201);
    const { pairing } = pairManuallyResponseSchema.parse(res.body);
    expect(pairing.roomId).toEqual(expect.any(Number));
    expectError(await post(world, senior, junior), 409, "ALREADY_PAIRED");
    expectError(await post(world, junior, junior), 400, "NOT_A_SENIOR");
    expectError(await post(world, senior, senior), 400, "NOT_A_JUNIOR");
    expectError(await post(world, { member: { id: 999999 } }, junior), 404, "MEMBER_NOT_FOUND");
    expectError(await post(world, senior, junior, senior), 403, "ADMIN_ONLY");
  });

  it("จับน้องคนเดียวพร้อมกันสองพี่ → มีคู่เดียว อีกคนได้ 409", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    const results = await Promise.all([post(world, a, junior), post(world, b, junior)]);
    const [row] = await sql("SELECT COUNT(*) AS n FROM pairings WHERE active_junior_id = ?", [junior.member.id]);
    expect(row.n).toBe(1);
    // ก่อนเริ่มบ้าน คนที่มาทีหลังอาจ "ย้าย" คู่ได้สำเร็จ (201) หรือชนกันพร้อมกัน (409)
    for (const res of results) expect([201, 409]).toContain(res.status);
    for (const res of results.filter((r) => r.status === 409)) expect(res.body.error.code).toBe("PAIRING_CONFLICT");
  });

  it("ย้ายคู่หลังเริ่ม → ห้องเก่าปิด (ประวัติอยู่) ห้องใหม่เปิด · ก่อนเริ่ม → ห้องเก่าหายไป", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 1 });
    const [a, b] = world.seniors;
    const [junior] = world.juniors;
    const first = await pair(world, a, junior);
    const second = await pair(world, b, junior);
    expect(await sql("SELECT id FROM chat_rooms WHERE id = ?", [first.roomId])).toEqual([]);

    await startPool(world.id);
    const third = await pair(world, a, junior);
    const [old] = await sql("SELECT closed_at AS closedAt FROM chat_rooms WHERE id = ?", [second.roomId]);
    expect(old.closedAt).not.toBeNull();
    expect((await table(world.admin, world)).pairings.map((p) => p.id)).toEqual([third.id]);
  });
});

describe("สุ่มจับคู่", () => {
  it("สุ่มเฉพาะน้องที่ยังไม่มีคู่ คู่เดิมอยู่ต่อ และแบ่งให้พี่เท่าๆ กัน", async () => {
    const world = await makeWorld({ seniors: 2, juniors: 5 }); // พี่ 3 คนรวมผู้ดูแล
    const kept = await pair(world, world.seniors[0], world.juniors[0]);
    const res = await world.admin.post(`/api/pools/${world.id}/pairings/random`);
    expect(res.status).toBe(200);
    const t = pairingTableSchema.parse(res.body);
    expect(t.pairings).toHaveLength(5);
    expect(t.unpairedJuniors).toEqual([]);
    expect(t.pairings.find((p) => p.id === kept.id)?.roomId).toBe(kept.roomId);
    const load = new Map();
    for (const p of t.pairings) load.set(p.senior.id, (load.get(p.senior.id) ?? 0) + 1);
    expect(Math.max(...load.values()) - Math.min(...load.values())).toBeLessThanOrEqual(1);
  });

  it("หลังเริ่มกิจกรรมยังสุ่มได้ (เฉพาะน้องที่ยังไม่มีคู่ คู่เดิมกับห้องแชทเดิมอยู่ต่อ) · เฉลยแล้วสุ่มไม่ได้", async () => {
    const world = await makeWorld({ seniors: 1, juniors: 2 }); // พี่ 2 คนรวมผู้ดูแล
    const kept = await pair(world, world.seniors[0], world.juniors[0]);
    await startPool(world.id);
    const url = `/api/pools/${world.id}/pairings/random`;
    const res = await world.admin.post(url);
    expect(res.status).toBe(200);
    const t = pairingTableSchema.parse(res.body);
    expect(t.pairings).toHaveLength(2);
    expect(t.unpairedJuniors).toEqual([]);
    expect(t.pairings.find((p) => p.id === kept.id)?.roomId).toBe(kept.roomId);
    await sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
    expectError(await world.admin.post(url), 409, "POOL_REVEALED");
  });
});

describe("ยกเลิกคู่", () => {
  it("หลังเริ่ม: 204 แล้วกดซ้ำ → PAIRING_ENDED · เฉลยแล้วจับ/ยกเลิกไม่ได้", async () => {
    const world = await makeWorld();
    const [senior] = world.seniors;
    const [junior] = world.juniors;
    const pairing = await pair(world, senior, junior);
    await startPool(world.id);
    const url = `/api/pools/${world.id}/pairings/${pairing.id}`;
    expectError(await senior.del(url), 403, "ADMIN_ONLY");
    expect((await world.admin.del(url)).status).toBe(204);
    expectError(await world.admin.del(url), 409, "PAIRING_ENDED");
    expectError(await world.admin.del(`/api/pools/${world.id}/pairings/999999`), 404, "PAIRING_NOT_FOUND");
    await sql("UPDATE pools SET end_at = ? WHERE id = ?", [new Date(), world.id]);
    expectError(await post(world, senior, junior), 409, "POOL_REVEALED");
    expectError(await world.admin.del(url), 409, "POOL_REVEALED");
  });
});
