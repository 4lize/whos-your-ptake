// เฉลย / ผลเฉลย / ยกเลิกเฉลย
import { describe, it, expect, afterAll } from "vitest";
import { revealResponseSchema, revealResultSchema } from "../../web/lib/contracts/reveal";
import { Client, close, signUp, sql } from "./helpers/api.js";
import { expectError, inHours, makeWorld, pair, setTimes, startPool, pairUpIdle } from "./helpers/world.js";

afterAll(close);

const reveal = (client, world, confirmName = "บ้านทดสอบ") =>
  client.post(`/api/pools/${world.id}/reveal`, { confirmName });
const unreveal = (client, world, body) =>
  body === undefined
    ? client.request("POST", `/api/pools/${world.id}/unreveal`)
    : client.post(`/api/pools/${world.id}/unreveal`, body);
const result = (client, world) => client.get(`/api/pools/${world.id}/reveal`);

async function scene() {
  const world = await makeWorld({ seniors: 2, juniors: 1 });
  const [owner, friend] = world.seniors;
  const [junior] = world.juniors;
  const pairing = await pair(world, owner, junior);
  await pairUpIdle(world, friend);
  await startPool(world.id);
  return { world, owner, friend, junior, pairing };
}
const ask = (s, client = s.friend) => client.post(`/api/pools/${s.world.id}/grants`, { pairingId: s.pairing.id });
const grantRows = (poolId) => sql("SELECT * FROM impersonation_grants WHERE pool_id = ? ORDER BY id", [poolId]);
const poolRow = async (id) =>
  (await sql("SELECT end_at AS endAt, revealed_at AS revealedAt FROM pools WHERE id = ?", [id]))[0];
const hoursAgo = (n) => new Date(Date.now() - n * 3600_000);
// สถานะที่ API แสดงให้พี่เจ้าของเห็น (คิดตอนอ่าน)
const statusOf = async (s, id) =>
  (await s.owner.get(`/api/pools/${s.world.id}/grants?as=granter`)).body.grants.find((g) => g.id === id).status;
// สิทธิ์ที่ใช้อยู่ของ friend + คำขอที่ยังรอของผู้ดูแล บนคู่เดียวกัน
async function twoGrants() {
  const s = await scene();
  const live = (await ask(s)).body.grant;
  await s.owner.post(`/api/grants/${live.id}/accept`);
  await pairUpIdle(s.world, s.world.admin);
  const pending = (await ask(s, s.world.admin)).body.grant;
  return { ...s, live, pending };
}

describe("กดเฉลย", () => {
  it("ผู้ดูแล + พิมพ์ชื่อบ้านตรง · กดซ้ำ 409 · ก่อนเฉลยไม่มีใครดูผลได้", async () => {
    const { world, owner } = await scene();
    expectError(await result(world.admin, world), 409, "NOT_REVEALED");
    expectError(await result(await signUp(), world), 404, "POOL_NOT_FOUND");
    expectError(await result(new Client(), world), 401, "UNAUTHORIZED");
    expectError(await reveal(owner, world), 403, "ADMIN_ONLY");
    expectError(await reveal(world.admin, world, "ผิด"), 400, "CONFIRM_NAME_MISMATCH");
    expectError(await reveal(world.admin, world, " "), 400, "VALIDATION_ERROR");

    const results = await Promise.all([reveal(world.admin, world), reveal(world.admin, world)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(revealResponseSchema.parse(results.find((r) => r.status === 200).body).pool.phase).toBe("REVEALED");
    expectError(await reveal(world.admin, world), 409, "ALREADY_REVEALED");
  });

  it("เลยเวลาจบ = เฉลยเอง", async () => {
    const { world, junior } = await scene();
    await setTimes(world.id, -10, -1);
    expect((await result(junior, world)).status).toBe(200);
    expectError(await reveal(world.admin, world), 409, "ALREADY_REVEALED");
  });
});

describe("ผลเฉลย", () => {
  it("คู่ + อวตาร + คำทาย + จำนวนข้อความสวมรอย (ไม่มีเนื้อความ)", async () => {
    const s = await scene();
    const { grant } = (await ask(s)).body;
    await s.owner.post(`/api/grants/${grant.id}/accept`);
    for (const body of ["ความลับหนึ่ง", "ความลับสอง"]) {
      await s.friend.post(`/api/rooms/${s.pairing.roomId}/messages`, { body });
    }
    await s.junior.put(`/api/pools/${s.world.id}/guess`, { seniorId: s.friend.member.id });
    await reveal(s.world.admin, s.world);

    const res = await result(s.junior, s.world);
    const body = revealResultSchema.parse(res.body);
    expect(body.pairs).toHaveLength(2); // คู่ที่ทดสอบ + คู่ของ friend (ต้องมีคู่ถึงจะสวมรอยได้)
    expect(body.pairs.find((p) => p.pairingId === s.pairing.id)).toMatchObject({
      senior: { memberId: s.owner.member.id, avatarName: s.owner.member.avatarName },
      junior: { memberId: s.junior.member.id },
      guess: { guessed: { memberId: s.friend.member.id }, correct: false },
    });
    expect(body.impersonations).toEqual([
      expect.objectContaining({ roomId: s.pairing.roomId, messageCount: 2 }),
    ]);
    expect(body.impersonations[0].impersonator.memberId).toBe(s.friend.member.id);
    expect(JSON.stringify(res.body)).not.toContain("ความลับ");
  });
});

describe("กดเฉลย = เลื่อนวันจบมาเป็นตอนนี้", () => {
  it("end_at = ตอนที่กด · ไม่ตั้ง revealed_at · ผลเฉลยบอกเวลาเดียวกัน", async () => {
    const { world, junior } = await scene();
    const from = Date.now();
    const { pool } = (await reveal(world.admin, world)).body;
    const row = await poolRow(world.id);
    expect(row.revealedAt).toBeNull();
    expect(row.endAt.getTime()).toBeGreaterThanOrEqual(from);
    expect(row.endAt.getTime()).toBeLessThanOrEqual(Date.now());
    expect(pool).toMatchObject({ phase: "REVEALED", revealedAt: null, endAt: row.endAt.toISOString() });
    expect((await result(junior, world)).body.revealedAt).toBe(pool.endAt);
  });

  it("เฉลยก่อนเริ่มได้ · ยกเลิกต้องตั้งวันจบหลังเวลาเริ่ม", async () => {
    const world = await makeWorld();
    await setTimes(world.id, 10, 100);
    expect((await reveal(world.admin, world)).body.pool.phase).toBe("REVEALED");
    expectError(await unreveal(world.admin, world, { endAt: inHours(5) }), 400, "BAD_DATES");
    expect((await unreveal(world.admin, world, { endAt: inHours(100) })).body.pool.phase).toBe("UPCOMING");
  });
});

describe("ยกเลิกเฉลย = เลื่อนวันจบออกไป", () => {
  it("ต้องส่ง endAt ในอนาคต · ไม่ส่ง/ย้อนหลัง/body ผิด → 400 และยังเฉลยอยู่", async () => {
    const { world, owner } = await scene();
    expectError(await unreveal(world.admin, world, { endAt: inHours(5) }), 409, "NOT_REVEALED");
    await reveal(world.admin, world);
    expectError(await unreveal(owner, world, { endAt: inHours(5) }), 403, "ADMIN_ONLY");
    expectError(await unreveal(world.admin, world), 400, "END_REQUIRED");
    expectError(await unreveal(world.admin, world, {}), 400, "END_REQUIRED");
    expectError(await unreveal(world.admin, world, { endAt: inHours(-2) }), 400, "END_IN_PAST");
    expectError(await unreveal(world.admin, world, { endAt: "พรุ่งนี้" }), 400, "VALIDATION_ERROR");
    expectError(await unreveal(world.admin, world, { endAt: inHours(5), other: 1 }), 400, "VALIDATION_ERROR");
    expectError(await world.admin.request("POST", `/api/pools/${world.id}/unreveal`, { raw: "{x" }), 400, "INVALID_JSON");
    expect((await result(owner, world)).status).toBe(200);

    const endAt = inHours(5);
    const res = await unreveal(world.admin, world, { endAt });
    expect(revealResponseSchema.parse(res.body).pool).toMatchObject({ phase: "RUNNING", revealedAt: null, endAt });
    expect((await world.admin.get(`/api/pools/${world.id}`)).body.pool).toEqual(res.body.pool);
    expectError(await result(owner, world), 409, "NOT_REVEALED");
    expect((await reveal(world.admin, world)).status).toBe(200);
  });

  it("เลยวันจบเองก็ยกเลิกได้ด้วย endAt ใหม่ · ข้อมูลเก่าที่มี revealed_at ยังนับว่าเฉลย และถูกล้าง", async () => {
    const { world } = await scene();
    await setTimes(world.id, -10, -1);
    expect((await unreveal(world.admin, world, { endAt: inHours(5) })).body.pool.phase).toBe("RUNNING");

    await sql("UPDATE pools SET revealed_at = ? WHERE id = ?", [hoursAgo(1), world.id]);
    expectError(await reveal(world.admin, world), 409, "ALREADY_REVEALED");
    expect((await unreveal(world.admin, world, { endAt: inHours(5) })).body.pool.phase).toBe("RUNNING");
    expect((await poolRow(world.id)).revealedAt).toBeNull();
  });

  it("สิทธิ์และคำขอที่ยังไม่หมดเวลากลับมาเอง · ไม่มีการเขียนทับ · คำทายคงอยู่", async () => {
    const s = await twoGrants();
    await s.junior.put(`/api/pools/${s.world.id}/guess`, { seniorId: s.owner.member.id });
    const before = await grantRows(s.world.id);

    await reveal(s.world.admin, s.world);
    expect(await statusOf(s, s.live.id)).toBe("ENDED_BY_REVEAL");
    expect(await statusOf(s, s.pending.id)).toBe("ENDED_BY_REVEAL");
    await unreveal(s.world.admin, s.world, { endAt: inHours(48) });

    expect(await grantRows(s.world.id)).toEqual(before);
    expect(await statusOf(s, s.live.id)).toBe("ACTIVE");
    expect(await statusOf(s, s.pending.id)).toBe("PENDING");
    expect((await s.friend.post(`/api/rooms/${s.pairing.roomId}/messages`, { body: "กลับมาแล้ว" })).status).toBe(201);
    expect((await s.junior.get(`/api/pools/${s.world.id}/guess`)).body.guess.seniorId).toBe(s.owner.member.id);
  });

  it("ครบ 24 / 48 ชม. ระหว่างที่เฉลยอยู่ = อ่านเป็นหมดอายุ แล้วขอใหม่ได้", async () => {
    const s = await twoGrants();
    await reveal(s.world.admin, s.world);
    // จำลองว่าเวลาผ่านไประหว่างที่เฉลย
    await sql("UPDATE impersonation_grants SET expires_at = ? WHERE id = ?", [hoursAgo(1), s.live.id]);
    await sql("UPDATE impersonation_grants SET requested_at = ? WHERE id = ?", [hoursAgo(49), s.pending.id]);
    await unreveal(s.world.admin, s.world, { endAt: inHours(48) });

    expect(await statusOf(s, s.live.id)).toBe("EXPIRED");
    expect(await statusOf(s, s.pending.id)).toBe("EXPIRED");
    expect((await s.friend.get(`/api/rooms/${s.pairing.roomId}`)).status).toBe(404);
    expect((await ask(s)).status).toBe(201);
  });
});
