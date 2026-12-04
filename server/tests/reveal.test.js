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
const grantRow = async (id) =>
  (await sql("SELECT status, end_reason AS reason, active_pairing_id AS slot FROM impersonation_grants WHERE id = ?", [id]))[0];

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

describe("ยกเลิกเฉลย", () => {
  it("เฉลยด้วยปุ่ม → ยกเลิก (body ว่าง) กลับเป็น RUNNING วันจบเดิม · กดเฉลยใหม่ได้", async () => {
    const { world, owner } = await scene();
    expectError(await unreveal(world.admin, world), 409, "NOT_REVEALED");
    await reveal(world.admin, world);
    expectError(await unreveal(owner, world), 403, "ADMIN_ONLY");
    const before = (await world.admin.get(`/api/pools/${world.id}`)).body.pool;
    const res = await unreveal(world.admin, world);
    expect(res.status).toBe(200);
    expect(revealResponseSchema.parse(res.body).pool).toMatchObject({
      phase: "RUNNING",
      revealedAt: null,
      endAt: before.endAt,
    });
    expect((await world.admin.get(`/api/pools/${world.id}`)).body.pool).toEqual(res.body.pool);
    expectError(await result(owner, world), 409, "NOT_REVEALED");
    expect((await reveal(world.admin, world)).status).toBe(200);
  });

  it("เลยวันจบแล้วต้องส่ง endAt ใหม่ที่อยู่ในอนาคต · body ผิด → 400", async () => {
    const { world } = await scene();
    await setTimes(world.id, -10, -1);
    expectError(await unreveal(world.admin, world), 400, "END_REQUIRED");
    expectError(await unreveal(world.admin, world, { endAt: inHours(-2) }), 400, "END_IN_PAST");
    expectError(await unreveal(world.admin, world, { endAt: "พรุ่งนี้" }), 400, "VALIDATION_ERROR");
    expectError(await unreveal(world.admin, world, { endAt: inHours(5), other: 1 }), 400, "VALIDATION_ERROR");
    expectError(await world.admin.request("POST", `/api/pools/${world.id}/unreveal`, { raw: "{x" }), 400, "INVALID_JSON");
    const endAt = inHours(5);
    expect((await unreveal(world.admin, world, { endAt })).body.pool).toMatchObject({ phase: "RUNNING", endAt });
  });

  it("สิทธิ์สวมรอยที่จบเพราะเฉลยไม่ฟื้น · ที่หมดเองก่อนแล้วเป็น EXPIRED · คำทายคงอยู่", async () => {
    const s = await scene();
    const live = (await ask(s)).body.grant;
    await s.owner.post(`/api/grants/${live.id}/accept`);
    await pairUpIdle(s.world, s.world.admin);
    const stale = (await ask(s, s.world.admin)).body.grant;
    await sql("UPDATE impersonation_grants SET requested_at = ? WHERE id = ?", [new Date(Date.now() - 49 * 3600_000), stale.id]);
    await s.junior.put(`/api/pools/${s.world.id}/guess`, { seniorId: s.owner.member.id });

    await reveal(s.world.admin, s.world);
    await unreveal(s.world.admin, s.world);

    expect(await grantRow(live.id)).toEqual({ status: "ENDED", reason: "REVEAL", slot: null });
    expect(await grantRow(stale.id)).toEqual({ status: "ENDED", reason: "EXPIRED", slot: null });
    expect((await s.friend.get(`/api/rooms/${s.pairing.roomId}`)).status).toBe(404);
    expect((await s.junior.get(`/api/pools/${s.world.id}/guess`)).body.guess.seniorId).toBe(s.owner.member.id);
    expect((await ask(s)).status).toBe(201);
  });
});
