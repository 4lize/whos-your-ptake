import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST as regenerate } from "@/app/api/pools/[poolId]/codes/regenerate/route";
import { GET as getPool } from "@/app/api/pools/[poolId]/route";
import { regenerateJoinCode } from "@/lib/services/pools";
import { TestClient, resetDb } from "./helpers/db";
import { joinWith, makePool, makeWorld, signUp } from "./helpers/world";

const P = (poolId: number) => ({ params: { poolId: String(poolId) } });
const regen = (c: TestClient, poolId: number, body: unknown) => c.call(regenerate, { method: "POST", body, ...P(poolId) });

describe("POST /api/pools/:poolId/codes/regenerate", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("replaces only that role's code: old one stops working, new one joins with that role", async () => {
    const w = await makeWorld();
    const r = await regen(w.admin.client, w.poolId, { role: "SENIOR" });
    expect(r.status).toBe(200);
    expect(r.body.codes.junior).toBe(w.codes.junior);
    expect(r.body.codes.senior).not.toBe(w.codes.senior);
    expect(r.body.codes.senior).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/);
    expect((await w.admin.client.call(getPool, P(w.poolId))).body.codes).toEqual(r.body.codes);

    const late = await signUp("Late");
    const old = await joinWith(late.client, w.codes.senior);
    expect([old.status, old.body.error.code]).toEqual([404, "INVALID_CODE"]);
    const fresh = await joinWith(late.client, r.body.codes.senior);
    expect(fresh.body.member.role).toBe("SENIOR");

    const j = await regen(w.admin.client, w.poolId, { role: "JUNIOR" });
    expect(j.body.codes.senior).toBe(r.body.codes.senior);
    expect(j.body.codes.junior).not.toBe(w.codes.junior);
    expect(await db.joinCode.count()).toBe(2);
    expect(await db.poolMember.count({ where: { poolId: w.poolId, status: "ACTIVE" } })).toBe(6); // สมาชิกเดิมไม่กระทบ
  });

  it("leaves other pools' codes alone", async () => {
    const w = await makeWorld();
    const other = await makePool((await signUp("Out")).client, { name: "อื่น" });
    await regen(w.admin.client, w.poolId, { role: "SENIOR" });
    const rows = await db.joinCode.findMany({ where: { poolId: other.poolId } });
    expect(rows.map((r) => r.code).sort()).toEqual([other.codes.senior, other.codes.junior].sort());
  });

  it("admin only: member 403, outsider 404, anonymous 401 · bad role 400", async () => {
    const w = await makeWorld();
    for (const [who, status] of [
      [w.bee.client, 403],
      [w.j1.client, 403],
      [(await signUp("Out")).client, 404],
      [new TestClient(), 401],
    ] as const) {
      expect((await regen(who, w.poolId, { role: "SENIOR" })).status).toBe(status);
    }
    for (const body of [{}, { role: "OBSERVER" }, { role: "senior" }]) {
      const r = await regen(w.admin.client, w.poolId, body);
      expect([r.status, r.body.error.code], JSON.stringify(body)).toEqual([400, "VALIDATION_ERROR"]);
    }
    const rows = await db.joinCode.findMany();
    expect(rows.map((r) => r.code).sort()).toEqual([w.codes.senior, w.codes.junior].sort());
  });

  it("draws again when the new code is already taken anywhere", async () => {
    const w = await makeWorld();
    const other = await makePool((await signUp("Out")).client, { name: "อื่น" });
    const draws = [w.codes.junior, other.codes.senior, "ZZZZ2222"]; // สองตัวแรกมีคนใช้แล้ว (บ้านนี้ / บ้านอื่น)
    const codes = await regenerateJoinCode(db, w.poolId, "SENIOR", () => draws.shift()!);
    expect(codes).toEqual({ senior: "ZZZZ2222", junior: w.codes.junior });
  });
});
