import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as getResult, POST as reveal } from "@/app/api/pools/[poolId]/reveal/route";
import { GET as getPool } from "@/app/api/pools/[poolId]/route";
import { GET as listMembers } from "@/app/api/pools/[poolId]/members/route";
import { GET as pairingTable, POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { PUT as putGuess } from "@/app/api/pools/[poolId]/guess/route";
import { revealNow } from "@/lib/services/reveal";
import { TestClient, resetDb } from "./helpers/db";
import { makeWorld, signUp, startPool } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });

const press = (c: TestClient, w: World, confirmName: unknown = "บ้านทดสอบ") =>
  c.call(reveal, { method: "POST", body: { confirmName }, ...P(w.poolId) });
const result = (c: TestClient, w: World) => c.call(getResult, P(w.poolId));

async function pair(w: World, seniorId: number, juniorId: number) {
  const r = await w.admin.client.call(pairRoute, { method: "POST", body: { seniorId, juniorId }, ...P(w.poolId) });
  expect(r.status).toBe(201);
  return r.body.pairing.id as number;
}

/** สิทธิ์สวมรอย + ข้อความสวมรอย ใส่ตรงในฐานข้อมูล (หน้าผลเฉลยแค่นับสิ่งที่เกิดขึ้นแล้ว) */
async function impersonated(w: World, pairingId: number, impersonatorId: number, messages: number) {
  const room = await db.chatRoom.findUniqueOrThrow({ where: { pairingId } });
  const grant = await db.impersonationGrant.create({
    data: { poolId: w.poolId, pairingId, impersonatorId, status: "ENDED", endReason: "EXPIRED" },
  });
  for (let i = 0; i < messages; i++) {
    await db.message.create({
      data: { roomId: room.id, senderId: impersonatorId, grantId: grant.id, body: `ลับ-${grant.id}-${i}` },
    });
  }
  return { roomId: room.id, grantId: grant.id };
}

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("POST /reveal", () => {
  it("only the admin, with the exact pool name; sets revealedAt and phase REVEALED", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    for (const who of [w.bee, w.j1, w.obs]) expect((await press(who.client, w)).status).toBe(403);
    const outsider = await signUp("Out");
    expect((await press(outsider.client, w)).status).toBe(404);
    expect((await press(new TestClient(), w)).status).toBe(401);

    const wrong = await press(w.admin.client, w, "บ้านอื่น");
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe("CONFIRM_NAME_MISMATCH");
    expect((await press(w.admin.client, w, null)).status).toBe(400); // null: undefined จะกลายเป็นค่าตั้งต้นของ press
    expect((await db.pool.findUniqueOrThrow({ where: { id: w.poolId } })).revealedAt).toBeNull();

    const ok = await press(w.admin.client, w, "  บ้านทดสอบ ");
    expect(ok.status).toBe(200);
    expect(ok.body.pool.phase).toBe("REVEALED");
    expect(ok.body.pool.revealedAt).not.toBeNull();
    expect((await w.j1.client.call(getPool, P(w.poolId))).body.pool.phase).toBe("REVEALED");
  });

  it("can't reveal twice (409), also when the second press still holds the old pool row (race)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    // จำลองสองคำขอที่อ่านบ้านพร้อมกัน: ทั้งคู่ถือแถวที่ยัง revealedAt = null
    const stale = await db.pool.findUniqueOrThrow({ where: { id: w.poolId } });
    await revealNow(db, stale, stale.name, new Date());
    const firstTime = (await db.pool.findUniqueOrThrow({ where: { id: w.poolId } })).revealedAt;
    await expect(revealNow(db, stale, stale.name, new Date(Date.now() + 5000))).rejects.toMatchObject({
      status: 409,
      code: "ALREADY_REVEALED",
    });
    expect((await db.pool.findUniqueOrThrow({ where: { id: w.poolId } })).revealedAt).toEqual(firstTime);
    const again = await press(w.admin.client, w);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_REVEALED");
  });

  it("after endAt the pool is revealed by itself: result is readable and the button says 409", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    expect((await result(w.j1.client, w)).status).toBe(409);
    const endAt = new Date(Date.now() - 1000);
    await db.pool.update({ where: { id: w.poolId }, data: { endAt } });
    expect((await press(w.admin.client, w)).status).toBe(409);
    const r = await result(w.j1.client, w);
    expect(r.status).toBe(200);
    expect(r.body.revealedAt).toBe(endAt.toISOString());
  });
});

describe("GET /reveal (result)", () => {
  it("409 before reveal for everyone, even the admin · outsiders 404 · anonymous 401", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    for (const who of [w.admin, w.bee, w.j1, w.obs]) {
      const r = await result(who.client, w);
      expect(r.status).toBe(409);
      expect(r.body.error.code).toBe("NOT_REVEALED");
      expect(JSON.stringify(r.body)).not.toContain("Bee");
    }
    const outsider = await signUp("Out");
    expect((await result(outsider.client, w)).status).toBe(404);
    expect((await result(new TestClient(), w)).status).toBe(401);
  });

  it("lists every active pair with avatar + real identity, each junior's guess and whether it was right", async () => {
    const w = await makeWorld();
    await db.poolMember.update({
      where: { id: w.bee.memberId },
      data: { avatarName: "แมวส้ม", avatarKey: "cat" },
    });
    await startPool(w.poolId);
    await pair(w, w.admin.memberId, w.j1.memberId); // คู่นี้จะถูกย้าย: ต้องไม่โผล่ในผล
    const p1 = await pair(w, w.bee.memberId, w.j1.memberId);
    const p2 = await pair(w, w.bee.memberId, w.j2.memberId);
    const g = await w.j1.client.call(putGuess, { method: "PUT", body: { seniorId: w.bee.memberId }, ...P(w.poolId) });
    expect(g.status).toBe(200);
    await press(w.admin.client, w);

    const r = await result(w.obs.client, w);
    expect(r.status).toBe(200);
    expect(r.body.pairs).toHaveLength(2);
    expect(r.body.pairs[0]).toEqual({
      pairingId: p1,
      senior: {
        memberId: w.bee.memberId,
        realName: "Real Bee",
        nickname: "Bee",
        photoKey: null,
        avatarName: "แมวส้ม",
        avatarKey: "cat",
      },
      junior: { memberId: w.j1.memberId, realName: "Real Jun1", nickname: "Jun1", photoKey: null },
      guess: {
        guessed: { memberId: w.bee.memberId, realName: "Real Bee", nickname: "Bee", photoKey: null },
        correct: true,
      },
    });
    expect(r.body.pairs[1]).toMatchObject({ pairingId: p2, guess: null });
    expect(r.body.impersonations).toEqual([]);
    expect(JSON.stringify(r.body)).not.toContain("@example.com");
    expect(JSON.stringify(r.body)).not.toContain("passwordHash");
  });

  it("a wrong guess is correct:false", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    await w.j1.client.call(putGuess, { method: "PUT", body: { seniorId: w.admin.memberId }, ...P(w.poolId) });
    await press(w.admin.client, w);
    const r = await result(w.j1.client, w);
    expect(r.body.pairs[0].guess).toMatchObject({ guessed: { memberId: w.admin.memberId }, correct: false });
  });

  it("counts impersonated messages per (impersonator, room) — no message text, only this pool, ended pairs included", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const old = await pair(w, w.bee.memberId, w.j1.memberId);
    const first = await impersonated(w, old, w.admin.memberId, 2);
    await impersonated(w, old, w.admin.memberId, 1); // สิทธิ์ครั้งที่สองของคนเดิม → รวมเป็นแถวเดียว
    await impersonated(w, old, w.admin.memberId, 0); // ขอแล้วไม่ได้พิมพ์ → ไม่นับ
    await pair(w, w.admin.memberId, w.j1.memberId); // ย้ายคู่: ประวัติสวมรอยยังต้องเฉลย
    const own = await db.message.create({ data: { roomId: first.roomId, senderId: w.bee.memberId, body: "พี่พิมพ์เอง" } });
    expect(own.grantId).toBeNull();
    await press(w.admin.client, w);

    const r = await result(w.j2.client, w);
    expect(r.body.impersonations).toEqual([
      {
        roomId: first.roomId,
        messageCount: 3,
        impersonator: expect.objectContaining({ memberId: w.admin.memberId, realName: "Real Admin" }),
        owner: expect.objectContaining({ memberId: w.bee.memberId, realName: "Real Bee" }),
        junior: expect.objectContaining({ memberId: w.j1.memberId, realName: "Real Jun1" }),
      },
    ]);
    expect(JSON.stringify(r.body)).not.toContain("ลับ-");
    expect(JSON.stringify(r.body)).not.toContain("พี่พิมพ์เอง");
  });

  it("another pool's impersonations never show up", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const p = await pair(w, w.bee.memberId, w.j1.memberId);
    await impersonated(w, p, w.admin.memberId, 1);
    const other = await signUp("Other");
    const otherPool = await db.pool.create({
      data: {
        name: "อีกบ้าน",
        startAt: new Date(Date.now() - 86400_000),
        endAt: new Date(Date.now() - 1000),
        createdById: other.userId,
        members: { create: { userId: other.userId, role: "OBSERVER", isAdmin: true } },
      },
    });
    const r = await other.client.call(getResult, P(otherPool.id));
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ pairs: [], impersonations: [] });
  });

  it("after reveal the other views open up: avatars for juniors and the pairing table for everyone", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "แมวส้ม", avatarKey: "cat" } });
    await startPool(w.poolId);
    await pair(w, w.bee.memberId, w.j1.memberId);
    const seen = async () => (await w.j2.client.call(listMembers, P(w.poolId))).body;
    expect(JSON.stringify(await seen())).not.toContain("แมวส้ม");
    expect((await w.j2.client.call(pairingTable, P(w.poolId))).status).toBe(403);

    await press(w.admin.client, w);
    expect(JSON.stringify(await seen())).toContain("แมวส้ม");
    expect((await w.j2.client.call(pairingTable, P(w.poolId))).status).toBe(200);
    // จับคู่ไม่ได้อีก
    const late = await w.admin.client.call(pairRoute, {
      method: "POST",
      body: { seniorId: w.admin.memberId, juniorId: w.j2.memberId },
      ...P(w.poolId),
    });
    expect(late.status).toBe(409);
  });
});
