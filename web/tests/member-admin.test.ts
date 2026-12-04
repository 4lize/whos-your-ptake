import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PATCH as patchMember } from "@/app/api/pools/[poolId]/members/[memberId]/route";
import { POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { TestClient, resetDb } from "./helpers/db";
import { makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
type Who = { client: TestClient };
const patch = (who: Who, poolId: number, memberId: number | string, body: unknown) =>
  who.client.call(patchMember, { method: "PATCH", body, params: { poolId: String(poolId), memberId: String(memberId) } });
const row = (id: number) => db.poolMember.findUniqueOrThrow({ where: { id } });
const outcome = (r: { status: number; body: { error?: { code: string } } }) => [r.status, r.body.error?.code];

async function pair(w: World, seniorId: number, juniorId: number) {
  const r = await w.admin.client.call(pairRoute, {
    method: "POST",
    body: { seniorId, juniorId },
    params: { poolId: String(w.poolId) },
  });
  expect(r.status).toBe(201);
}

describe("PATCH /api/pools/:poolId/members/:memberId", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("admin adds and removes the admin flag → { member }; the role stays", async () => {
    const w = await makeWorld();
    const up = await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    expect(up.status).toBe(200);
    expect(up.body.member).toMatchObject({ id: w.bee.memberId, role: "SENIOR", isAdmin: true, isMe: false });
    // ผู้ดูแลคนใหม่ใช้สิทธิ์ได้จริง
    const obs = await patch(w.bee, w.poolId, w.obs.memberId, { isAdmin: true });
    expect(obs.body.member).toMatchObject({ role: "OBSERVER", isAdmin: true });
    expect((await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: false })).status).toBe(200);
    expect(await row(w.bee.memberId)).toMatchObject({ role: "SENIOR", isAdmin: false });
    expect((await patch(w.bee, w.poolId, w.obs.memberId, { isAdmin: false })).status).toBe(403);
  });

  it("roles are fixed: a body with role (or any other field) is refused and nothing changes", async () => {
    const w = await makeWorld();
    for (const body of [{ role: "JUNIOR" }, { role: "OBSERVER", isAdmin: true }, { isAdmin: true, status: "LEFT" }]) {
      expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, body))).toEqual([400, "VALIDATION_ERROR"]);
    }
    expect(await row(w.bee.memberId)).toMatchObject({ role: "SENIOR", isAdmin: false, status: "ACTIVE" });
  });

  it("works while running and after reveal, and for someone with an active pair; the pair and avatar stay", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "Moonlight", avatarKey: "cat" } });
    await pair(w, w.bee.memberId, w.j1.memberId);
    await startPool(w.poolId);
    expect((await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true })).status).toBe(200);
    expect(await row(w.bee.memberId)).toMatchObject({ isAdmin: true, avatarName: "Moonlight" });
    await revealPool(w.poolId);
    expect((await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: false })).status).toBe(200);
    expect((await row(w.bee.memberId)).isAdmin).toBe(false);
    expect(await db.pairing.count({ where: { activeJuniorId: w.j1.memberId, seniorId: w.bee.memberId } })).toBe(1);
  });

  it("a pool always keeps an admin", async () => {
    const w = await makeWorld();
    expect(outcome(await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false }))).toEqual([409, "LAST_ADMIN"]);
    // ผู้ดูแลที่ออกจากบ้านไปแล้วไม่นับ
    await db.poolMember.update({ where: { id: w.obs.memberId }, data: { status: "LEFT", isAdmin: true } });
    expect(outcome(await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false }))).toEqual([409, "LAST_ADMIN"]);

    await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    const down = await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false });
    expect(down.body.member).toMatchObject({ isAdmin: false, isMe: true });
    expect((await row(w.admin.memberId)).isAdmin).toBe(false);
  });

  it("a junior can never be an admin (an admin sees the pairing table); sending false is a no-op", async () => {
    const w = await makeWorld();
    for (const when of [async () => {}, () => startPool(w.poolId), () => revealPool(w.poolId)]) {
      await when();
      expect(outcome(await patch(w.admin, w.poolId, w.j1.memberId, { isAdmin: true }))).toEqual([409, "JUNIOR_ADMIN"]);
    }
    expect((await patch(w.admin, w.poolId, w.j1.memberId, { isAdmin: false })).status).toBe(200);
    expect((await row(w.j1.memberId)).isAdmin).toBe(false);
  });

  it("404 for unknown, ex- or other-pool members · member 403 · outsider 404 · anonymous 401 · 400 bad body", async () => {
    const w = await makeWorld();
    const outsider = await signUp("Out");
    const other = await makePool(outsider.client, { name: "อื่น" });
    for (const id of [99999, other.memberId, "abc"]) {
      expect((await patch(w.admin, w.poolId, id, { isAdmin: false })).status).toBe(404);
    }
    expect((await row(other.memberId)).isAdmin).toBe(true);
    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { status: "LEFT" } });
    expect(outcome(await patch(w.admin, w.poolId, w.j2.memberId, { isAdmin: true }))).toEqual([404, "MEMBER_NOT_FOUND"]);

    expect((await patch(w.bee, w.poolId, w.obs.memberId, { isAdmin: true })).status).toBe(403);
    expect((await patch(w.bee, w.poolId, w.bee.memberId, { isAdmin: true })).status).toBe(403);
    expect((await patch(outsider, w.poolId, w.bee.memberId, { isAdmin: true })).status).toBe(404);
    expect((await patch({ client: new TestClient() }, w.poolId, w.bee.memberId, { isAdmin: true })).status).toBe(401);
    for (const body of [{}, { isAdmin: "yes" }, { isAdmin: null }]) {
      expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, body))).toEqual([400, "VALIDATION_ERROR"]);
    }
  });

  it("two admins stepping down at the same moment never leave the pool without one", async () => {
    // หมายเหตุ: ฐานข้อมูลทดสอบในเครื่องยังผ่านข้อนี้แม้ถอด FOR UPDATE ออก — ข้อนี้จึงเช็กผลลัพธ์ ไม่ได้พิสูจน์ตัวล็อก
    const w = await makeWorld();
    await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    const results = await Promise.all([
      patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false }),
      patch(w.bee, w.poolId, w.bee.memberId, { isAdmin: false }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.poolMember.count({ where: { poolId: w.poolId, isAdmin: true } })).toBe(1);
  });
});
