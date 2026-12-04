import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { PATCH as patchMember } from "@/app/api/pools/[poolId]/members/[memberId]/route";
import { POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { PUT as putGuess } from "@/app/api/pools/[poolId]/guess/route";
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

  it("admin changes a member's role and admin flag → { member }", async () => {
    const w = await makeWorld();
    const r = await patch(w.admin, w.poolId, w.obs.memberId, { role: "JUNIOR" });
    expect(r.status).toBe(200);
    expect(r.body.member).toMatchObject({ id: w.obs.memberId, role: "JUNIOR", isAdmin: false, isMe: false, nickname: "Obs" });
    expect((await row(w.obs.memberId)).role).toBe("JUNIOR");

    const up = await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    expect(up.body.member).toMatchObject({ role: "SENIOR", isAdmin: true });
    // ผู้ดูแลคนใหม่ใช้สิทธิ์ได้จริง
    expect((await patch(w.bee, w.poolId, w.j1.memberId, { role: "OBSERVER" })).status).toBe(200);
    expect((await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: false })).status).toBe(200);
    expect((await patch(w.bee, w.poolId, w.j1.memberId, { role: "JUNIOR" })).status).toBe(403);
  });

  it("the creator can move themself to OBSERVER and stays admin (spec amendment)", async () => {
    const w = await makeWorld();
    const r = await patch(w.admin, w.poolId, w.admin.memberId, { role: "OBSERVER" });
    expect(r.body.member).toMatchObject({ role: "OBSERVER", isAdmin: true, isMe: true });
    expect((await patch(w.admin, w.poolId, w.obs.memberId, { role: "SENIOR" })).status).toBe(200);
  });

  it("leaving SENIOR drops the avatar (the name becomes free again); coming back needs a new one", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "Moonlight", avatarKey: "cat" } });
    await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true }); // ไม่ได้เปลี่ยนบทบาท อวตารต้องอยู่
    expect((await row(w.bee.memberId)).avatarName).toBe("Moonlight");

    await patch(w.admin, w.poolId, w.bee.memberId, { role: "OBSERVER" });
    expect(await row(w.bee.memberId)).toMatchObject({ avatarName: null, avatarKey: null });
    const back = await patch(w.admin, w.poolId, w.bee.memberId, { role: "SENIOR" });
    expect(back.body.member).toMatchObject({ role: "SENIOR", avatarName: null });
  });

  it("a role change removes guesses made by or pointing at that person", async () => {
    const w = await makeWorld();
    const guess = (who: Who, seniorId: number) =>
      who.client.call(putGuess, { method: "PUT", body: { seniorId }, params: { poolId: String(w.poolId) } });
    expect((await guess(w.j1, w.bee.memberId)).status).toBe(200);
    expect((await guess(w.j2, w.admin.memberId)).status).toBe(200);

    await patch(w.admin, w.poolId, w.bee.memberId, { role: "OBSERVER" }); // เป้าของ j1 ไม่ใช่พี่แล้ว
    expect(await db.guess.findMany({ select: { juniorId: true } })).toEqual([{ juniorId: w.j2.memberId }]);
    await patch(w.admin, w.poolId, w.j2.memberId, { role: "OBSERVER" }); // คนทายไม่ใช่น้องแล้ว
    expect(await db.guess.count()).toBe(0);
  });

  it("someone with an active pair can't be changed (either side); unpaired people can", async () => {
    const w = await makeWorld();
    await pair(w, w.bee.memberId, w.j1.memberId);
    for (const id of [w.bee.memberId, w.j1.memberId]) {
      expect(outcome(await patch(w.admin, w.poolId, id, { role: "OBSERVER" }))).toEqual([409, "HAS_ACTIVE_PAIR"]);
    }
    expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true }))).toEqual([409, "HAS_ACTIVE_PAIR"]);
    expect((await row(w.bee.memberId)).role).toBe("SENIOR");
    expect((await patch(w.admin, w.poolId, w.j2.memberId, { role: "OBSERVER" })).status).toBe(200);
  });

  it("only before start: running or revealed → 409; sending the current values is a no-op at any time", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    expect(outcome(await patch(w.admin, w.poolId, w.obs.memberId, { role: "JUNIOR" }))).toEqual([409, "POOL_STARTED"]);
    expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true }))).toEqual([409, "POOL_STARTED"]);
    const same = await patch(w.admin, w.poolId, w.bee.memberId, { role: "SENIOR", isAdmin: false });
    expect(same.status).toBe(200);
    expect((await patch(w.admin, w.poolId, w.bee.memberId, {})).status).toBe(200);
    await revealPool(w.poolId);
    expect(outcome(await patch(w.admin, w.poolId, w.obs.memberId, { role: "JUNIOR" }))).toEqual([409, "POOL_STARTED"]);
    expect((await row(w.obs.memberId)).role).toBe("OBSERVER");
  });

  it("a pool always keeps an admin", async () => {
    const w = await makeWorld();
    expect(outcome(await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false }))).toEqual([409, "LAST_ADMIN"]);
    // ผู้ดูแลที่ออกจากบ้านไปแล้วไม่นับ
    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { status: "LEFT" } });
    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { isAdmin: true } });
    expect(outcome(await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false }))).toEqual([409, "LAST_ADMIN"]);

    await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    expect((await patch(w.admin, w.poolId, w.admin.memberId, { isAdmin: false })).status).toBe(200);
    expect((await row(w.admin.memberId)).isAdmin).toBe(false);
  });

  it("a junior can never be an admin (an admin sees the pairing table)", async () => {
    const w = await makeWorld();
    expect(outcome(await patch(w.admin, w.poolId, w.j1.memberId, { isAdmin: true }))).toEqual([409, "JUNIOR_ADMIN"]);
    expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, { role: "JUNIOR", isAdmin: true }))).toEqual([409, "JUNIOR_ADMIN"]);
    await patch(w.admin, w.poolId, w.bee.memberId, { isAdmin: true });
    expect(outcome(await patch(w.admin, w.poolId, w.bee.memberId, { role: "JUNIOR" }))).toEqual([409, "JUNIOR_ADMIN"]);
    // เปลี่ยนเป็นน้องพร้อมถอดสิทธิ์ผู้ดูแลได้
    expect((await patch(w.admin, w.poolId, w.bee.memberId, { role: "JUNIOR", isAdmin: false })).status).toBe(200);
  });

  it("404 for unknown, ex- or other-pool members · member 403 · outsider 404 · anonymous 401 · 400 bad body", async () => {
    const w = await makeWorld();
    const outsider = await signUp("Out");
    const other = await makePool(outsider.client, { name: "อื่น" });
    for (const id of [99999, other.memberId, "abc"]) {
      expect((await patch(w.admin, w.poolId, id, { role: "OBSERVER" })).status).toBe(404);
    }
    expect((await row(other.memberId)).role).toBe("SENIOR");
    await db.poolMember.update({ where: { id: w.j2.memberId }, data: { status: "LEFT" } });
    expect(outcome(await patch(w.admin, w.poolId, w.j2.memberId, { role: "OBSERVER" }))).toEqual([404, "MEMBER_NOT_FOUND"]);

    expect((await patch(w.bee, w.poolId, w.j1.memberId, { role: "OBSERVER" })).status).toBe(403);
    expect((await patch(w.bee, w.poolId, w.bee.memberId, { isAdmin: true })).status).toBe(403);
    expect((await patch(outsider, w.poolId, w.j1.memberId, { role: "OBSERVER" })).status).toBe(404);
    expect((await patch({ client: new TestClient() }, w.poolId, w.j1.memberId, {})).status).toBe(401);
    for (const body of [{ role: "ADMIN" }, { role: null }, { isAdmin: "yes" }]) {
      expect(outcome(await patch(w.admin, w.poolId, w.j1.memberId, body))).toEqual([400, "VALIDATION_ERROR"]);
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
