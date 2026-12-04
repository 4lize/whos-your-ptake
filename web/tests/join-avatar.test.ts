import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { TestClient, resetDb } from "./helpers/db";
import { joinRoute, makePool, makeWorld, revealPool, signUp } from "./helpers/world";

const join = (c: TestClient, body: unknown) => c.call(joinRoute, { method: "POST", body });

async function pool() {
  const owner = await signUp("Owner");
  const p = await makePool(owner.client);
  return { owner, ...p };
}

describe("POST /api/pools/join with avatar (senior code)", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("senior code + avatar → 201, avatar saved, needsAvatar false", async () => {
    const p = await pool();
    const late = await signUp("Late");
    const r = await join(late.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-1" });
    expect(r.status).toBe(201);
    expect(r.body.member).toMatchObject({ role: "SENIOR", avatarName: "แมวส้ม", avatarKey: "cat-1" });
    expect(r.body.needsAvatar).toBe(false);
    const row = await db.poolMember.findUniqueOrThrow({ where: { id: r.body.member.id } });
    expect(row).toMatchObject({ avatarName: "แมวส้ม", avatarKey: "cat-1" });
  });

  it("senior code without avatar (either field) → 400 and no member row", async () => {
    const p = await pool();
    const late = await signUp("Late");
    for (const body of [
      { code: p.codes.senior },
      { code: p.codes.senior, avatarName: "แมวส้ม" },
      { code: p.codes.senior, avatarKey: "cat-1" },
      { code: p.codes.senior, avatarName: "  ", avatarKey: "cat-1" },
    ]) {
      const r = await join(late.client, body);
      expect(r.status).toBe(400);
    }
    expect(await db.poolMember.count({ where: { userId: late.userId } })).toBe(0);
  });

  it("bad avatarKey → 400", async () => {
    const p = await pool();
    const late = await signUp("Late");
    const r = await join(late.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "Has Space" });
    expect(r.status).toBe(400);
    expect(await db.poolMember.count({ where: { userId: late.userId } })).toBe(0);
  });

  it("junior code ignores avatar fields (still null) and needs none", async () => {
    const p = await pool();
    const a = await signUp("JuniorA");
    const ra = await join(a.client, { code: p.codes.junior });
    expect(ra.status).toBe(201);
    const b = await signUp("JuniorB");
    const rb = await join(b.client, { code: p.codes.junior, avatarName: "แมวส้ม", avatarKey: "cat-1" });
    expect(rb.status).toBe(201);
    expect(rb.body.member).toMatchObject({ role: "JUNIOR", avatarName: null, avatarKey: null });
    expect((await db.poolMember.findUniqueOrThrow({ where: { id: rb.body.member.id } })).avatarName).toBeNull();
  });

  it("name taken in the pool → 409 AVATAR_NAME_TAKEN and the user is NOT a member (can retry)", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "แมวส้ม", avatarKey: "cat-1" } });
    const late = await signUp("Late");
    const r = await join(late.client, { code: w.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-2" });
    expect([r.status, r.body.error.code]).toEqual([409, "AVATAR_NAME_TAKEN"]);
    expect(await db.poolMember.count({ where: { userId: late.userId } })).toBe(0);
    const again = await join(late.client, { code: w.codes.senior, avatarName: "หมีขาว", avatarKey: "bear-1" });
    expect(again.status).toBe(201);
  });

  it("name equal to a member's real name or nickname → 409 AVATAR_NAME_REVEALS (case-insensitive)", async () => {
    const w = await makeWorld();
    const late = await signUp("Late");
    for (const name of ["jun1", "REAL JUN1", "Bee"]) {
      const r = await join(late.client, { code: w.codes.senior, avatarName: name, avatarKey: "cat-1" });
      expect([r.status, r.body.error.code, name]).toEqual([409, "AVATAR_NAME_REVEALS", name]);
    }
    expect(await db.poolMember.count({ where: { userId: late.userId } })).toBe(0);
  });

  it("name equal to the joiner's OWN real name or nickname → 409 AVATAR_NAME_REVEALS", async () => {
    const p = await pool();
    const late = await signUp("Latecomer");
    for (const name of ["latecomer", "Real Latecomer"]) {
      const r = await join(late.client, { code: p.codes.senior, avatarName: name, avatarKey: "cat-1" });
      expect([r.status, r.body.error.code]).toEqual([409, "AVATAR_NAME_REVEALS"]);
    }
    expect(await db.poolMember.count({ where: { userId: late.userId } })).toBe(0);
  });

  it("already a member → 409 ALREADY_MEMBER (avatar of the first join untouched)", async () => {
    const p = await pool();
    const late = await signUp("Late");
    await join(late.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-1" });
    const r = await join(late.client, { code: p.codes.senior, avatarName: "หมีขาว", avatarKey: "bear-1" });
    expect([r.status, r.body.error.code]).toEqual([409, "ALREADY_MEMBER"]);
    const row = await db.poolMember.findFirstOrThrow({ where: { userId: late.userId } });
    expect(row.avatarName).toBe("แมวส้ม");
  });

  it("revealed pool → 409 POOL_REVEALED even with an avatar", async () => {
    const p = await pool();
    await revealPool(p.poolId);
    const late = await signUp("Late");
    const r = await join(late.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-1" });
    expect([r.status, r.body.error.code]).toEqual([409, "POOL_REVEALED"]);
  });

  it("two simultaneous joins with the same avatar name: one 201, one 409, one member row", async () => {
    const p = await pool();
    const a = await signUp("RaceA");
    const b = await signUp("RaceB");
    const [ra, rb] = await Promise.all([
      join(a.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-1" }),
      join(b.client, { code: p.codes.senior, avatarName: "แมวส้ม", avatarKey: "cat-1" }),
    ]);
    expect([ra.status, rb.status].sort()).toEqual([201, 409]);
    expect(await db.poolMember.count({ where: { poolId: p.poolId, avatarName: "แมวส้ม" } })).toBe(1);
  });
});
