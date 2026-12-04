import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as getPool, PATCH as patchPool } from "@/app/api/pools/[poolId]/route";
import { updatePool } from "@/lib/services/pools";
import { TestClient, resetDb } from "./helpers/db";
import { makeWorld, revealPool, signUp, startPool } from "./helpers/world";

const DAY = 86400_000;
const iso = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY).toISOString();
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });
const patch = (c: TestClient, poolId: number, body: unknown) => c.call(patchPool, { method: "PATCH", body, ...P(poolId) });
const row = (poolId: number) => db.pool.findUniqueOrThrow({ where: { id: poolId } });

describe("PATCH /api/pools/:poolId", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("admin renames and reschedules before start → { pool } with phase", async () => {
    const w = await makeWorld();
    const [startAt, endAt] = [iso(2), iso(40)];
    const r = await patch(w.admin.client, w.poolId, { name: "  บ้านใหม่  ", description: "คำอธิบาย", startAt, endAt });
    expect(r.status).toBe(200);
    expect(r.body.pool).toMatchObject({ id: w.poolId, name: "บ้านใหม่", description: "คำอธิบาย", startAt, endAt, phase: "UPCOMING" });
    expect((await w.bee.client.call(getPool, P(w.poolId))).body.pool).toEqual(r.body.pool);

    const partial = await patch(w.admin.client, w.poolId, { description: "" });
    expect(partial.body.pool).toMatchObject({ name: "บ้านใหม่", description: "", startAt, endAt });
    expect((await patch(w.admin.client, w.poolId, {})).body.pool).toEqual(partial.body.pool);
  });

  it("moving startAt into the past starts the pool; after that startAt is locked but endAt can move", async () => {
    const w = await makeWorld();
    const r = await patch(w.admin.client, w.poolId, { startAt: iso(-1) });
    expect(r.body.pool.phase).toBe("RUNNING");

    const locked = await patch(w.admin.client, w.poolId, { startAt: iso(3), name: "ไม่ควรเปลี่ยน" });
    expect(locked.status).toBe(409);
    expect(locked.body.error.code).toBe("POOL_STARTED");
    expect((await row(w.poolId)).name).toBe("บ้านทดสอบ"); // ปฏิเสธทั้งคำขอ ไม่บันทึกครึ่งเดียว

    const endAt = iso(60);
    const ok = await patch(w.admin.client, w.poolId, { startAt: r.body.pool.startAt, endAt, name: "เปลี่ยนได้" });
    expect(ok.status).toBe(200);
    expect(ok.body.pool).toMatchObject({ endAt, name: "เปลี่ยนได้" });
  });

  it("after reveal the dates are locked; name and description can still change", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await revealPool(w.poolId);
    const r = await patch(w.admin.client, w.poolId, { endAt: iso(60) });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("POOL_REVEALED");
    expect((await patch(w.admin.client, w.poolId, { name: "ความทรงจำ" })).body.pool).toMatchObject({
      name: "ความทรงจำ",
      phase: "REVEALED",
    });
  });

  it("cannot un-reveal a pool whose end time has passed", async () => {
    const w = await makeWorld();
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date(Date.now() - 2 * DAY), endAt: new Date(Date.now() - DAY) } });
    const r = await patch(w.admin.client, w.poolId, { endAt: iso(10) });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("POOL_REVEALED");
  });

  it("400: end in the past, start not before end, bad values", async () => {
    const w = await makeWorld();
    const before = await row(w.poolId);
    const past = await patch(w.admin.client, w.poolId, { endAt: iso(-1) });
    expect([past.status, past.body.error.code]).toEqual([400, "END_IN_PAST"]);
    const range = await patch(w.admin.client, w.poolId, { startAt: iso(50) });
    expect([range.status, range.body.error.code]).toEqual([400, "BAD_DATES"]);
    for (const body of [{ name: "  " }, { name: "x".repeat(101) }, { description: "x".repeat(501) }, { startAt: "พรุ่งนี้" }, { name: null }]) {
      const r = await patch(w.admin.client, w.poolId, body);
      expect([r.status, r.body.error.code], JSON.stringify(body)).toEqual([400, "VALIDATION_ERROR"]);
    }
    expect(await row(w.poolId)).toEqual(before);
  });

  it("admin only: member 403, outsider 404, anonymous 401 · revealedAt/createdById are ignored", async () => {
    const w = await makeWorld();
    expect((await patch(w.bee.client, w.poolId, { name: "x" })).status).toBe(403);
    expect((await patch(w.j1.client, w.poolId, { name: "x" })).status).toBe(403);
    expect((await patch((await signUp("Out")).client, w.poolId, { name: "x" })).status).toBe(404);
    expect((await patch(new TestClient(), w.poolId, { name: "x" })).status).toBe(401);
    const before = await row(w.poolId);
    await patch(w.admin.client, w.poolId, { revealedAt: iso(0), createdById: 999, id: 999 });
    expect(await row(w.poolId)).toEqual(before);
  });

  it("a stale read cannot get past the lock: reveal / start that happened meanwhile → 409, nothing saved", async () => {
    const w = await makeWorld();
    const stale = await row(w.poolId); // อ่านตอนยังไม่เริ่ม
    const attempt = (input: Record<string, string>) => updatePool(db, stale, input, new Date());

    await revealPool(w.poolId);
    await expect(attempt({ endAt: iso(60) })).rejects.toMatchObject({ status: 409, code: "POOL_CHANGED" });
    await expect(attempt({ startAt: iso(2) })).rejects.toMatchObject({ code: "POOL_CHANGED" });

    await db.pool.update({ where: { id: w.poolId }, data: { revealedAt: null, startAt: new Date(Date.now() - 1000) } });
    await expect(attempt({ startAt: iso(2) })).rejects.toMatchObject({ code: "POOL_CHANGED" });

    // อีกคนเพิ่งเลื่อนวันสิ้นสุดมาก่อนวันเริ่มที่เรากำลังจะตั้ง
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: stale.startAt, endAt: new Date(Date.now() + 3 * DAY) } });
    await expect(attempt({ startAt: iso(5) })).rejects.toMatchObject({ code: "POOL_CHANGED" });
    expect((await row(w.poolId)).startAt).toEqual(stale.startAt);

    // อีกคนเพิ่งเลื่อนวันเริ่มไปหลังวันสิ้นสุดที่เรากำลังจะตั้ง
    await db.pool.update({ where: { id: w.poolId }, data: { startAt: new Date(Date.now() + 20 * DAY), endAt: stale.endAt } });
    await expect(attempt({ endAt: iso(10) })).rejects.toMatchObject({ code: "POOL_CHANGED" });
    expect((await row(w.poolId)).endAt).toEqual(stale.endAt);
  });
});
