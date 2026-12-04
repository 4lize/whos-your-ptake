import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { DELETE as leave } from "@/app/api/pools/[poolId]/members/me/route";
import { GET as getPool } from "@/app/api/pools/[poolId]/route";
import { GET as listPools } from "@/app/api/pools/route";
import { GET as listMembers } from "@/app/api/pools/[poolId]/members/route";
import { GET as getTable, POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { DELETE as unpairRoute } from "@/app/api/pools/[poolId]/pairings/[pairingId]/route";
import { PATCH as patchMember } from "@/app/api/pools/[poolId]/members/[memberId]/route";
import { POST as createPost } from "@/app/api/pools/[poolId]/posts/route";
import { TestClient, resetDb } from "./helpers/db";
import { chatWorld, listMessages, send } from "./helpers/chat";
import { acceptGrant, addSenior, requestGrant } from "./helpers/grants";
import { joinWith, makeWorld, revealPool, signUp } from "./helpers/world";

type W = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number, extra: Record<string, string> = {}) => ({ params: { poolId: String(poolId), ...extra } });
const leaveBy = (who: { client: TestClient }, w: W) => who.client.call(leave, { method: "DELETE", ...P(w.poolId) });
const row = (memberId: number) => db.poolMember.findUniqueOrThrow({ where: { id: memberId } });
const pairUp = (w: W, seniorId: number, juniorId: number) =>
  w.admin.client.call(pairRoute, { method: "POST", body: { seniorId, juniorId }, ...P(w.poolId) });

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("DELETE /api/pools/:poolId/members/me (leave the house)", () => {
  it("before the start anyone may leave: row becomes LEFT, the house disappears for them, the roster drops them", async () => {
    const w = await makeWorld();
    const r = await leaveBy(w.j2, w);
    expect([r.status, r.body]).toEqual([200, { ok: true }]);
    expect((await row(w.j2.memberId)).status).toBe("LEFT");
    expect((await w.j2.client.call(getPool, P(w.poolId))).status).toBe(404);
    expect((await w.j2.client.call(listPools)).body.pools).toEqual([]);
    const roster = (await w.admin.client.call(listMembers, P(w.poolId))).body.members;
    expect(roster.some((m: { id: number }) => m.id === w.j2.memberId)).toBe(false);
    expect((await leaveBy(w.j2, w)).status).toBe(404); // ออกไปแล้ว
  });

  it("before the start their pairing is removed (room and all); the partner is waiting again; a senior's avatar is freed", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "แมวส้ม", avatarKey: "cat-1" } });
    await pairUp(w, w.bee.memberId, w.j1.memberId);
    expect(await db.chatRoom.count({ where: { type: "PAIR" } })).toBe(1);

    expect((await leaveBy(w.bee, w)).status).toBe(200);
    expect(await db.pairing.count()).toBe(0);
    expect(await db.chatRoom.count({ where: { type: "PAIR" } })).toBe(0);
    expect(await row(w.bee.memberId)).toMatchObject({ status: "LEFT", avatarName: null, avatarKey: null });
    const table = (await w.admin.client.call(getTable, P(w.poolId))).body;
    expect(JSON.stringify(table.unpairedJuniors)).toContain("Jun1");
    // ชื่ออวตารที่ว่างแล้วคนอื่นใช้ได้
    const late = await signUp("Late");
    const j = await joinWith(late.client, w.codes.senior, { avatarName: "แมวส้ม", avatarKey: "cat-1" });
    expect(j.status).toBe(201);
  });

  it("before the start a paired junior can leave too; the senior stays and is free", async () => {
    const w = await makeWorld();
    await pairUp(w, w.bee.memberId, w.j1.memberId);
    expect((await leaveBy(w.j1, w)).status).toBe(200);
    expect(await db.pairing.count()).toBe(0);
    expect((await row(w.bee.memberId)).status).toBe("ACTIVE");
  });

  it("after the start: a paired member can't leave (409 PAIRED), nothing changes", async () => {
    const { w } = await chatWorld();
    for (const who of [w.bee, w.j1]) {
      const r = await leaveBy(who, w);
      expect([r.status, r.body.error.code]).toEqual([409, "PAIRED"]);
      expect((await row(who.memberId)).status).toBe("ACTIVE");
    }
    expect(await db.pairing.count({ where: { activeJuniorId: { not: null } } })).toBe(2);
  });

  it("after the start: unpaired members and observers leave freely; once the pair is ended the paired ones can too", async () => {
    const { w, room1 } = await chatWorld();
    const cee = await addSenior(w, "Cee");
    expect((await leaveBy(cee, w)).status).toBe(200);
    expect((await leaveBy(w.obs, w)).status).toBe(200);

    expect((await leaveBy(w.j1, w)).status).toBe(409);
    await w.admin.client.call(unpairRoute, { method: "DELETE", ...P(w.poolId, { pairingId: String(room1.pairingId) }) });
    expect((await leaveBy(w.j1, w)).status).toBe(200);
    expect(await db.pairing.count()).toBe(2); // คู่ที่จบแล้วยังอยู่ (ประวัติ)
  });

  it("after the reveal a paired member still can't leave; an observer can", async () => {
    const { w } = await chatWorld();
    await revealPool(w.poolId);
    expect((await leaveBy(w.bee, w)).status).toBe(409);
    expect((await leaveBy(w.obs, w)).status).toBe(200);
  });

  it("the last admin can't leave (409 LAST_ADMIN) until another admin exists", async () => {
    const w = await makeWorld();
    const r = await leaveBy(w.admin, w);
    expect([r.status, r.body.error.code]).toEqual([409, "LAST_ADMIN"]);
    expect((await row(w.admin.memberId)).status).toBe("ACTIVE");
    await w.admin.client.call(patchMember, { method: "PATCH", body: { isAdmin: true }, ...P(w.poolId, { memberId: String(w.bee.memberId) }) });
    expect((await leaveBy(w.admin, w)).status).toBe(200);
    expect((await row(w.admin.memberId)).isAdmin).toBe(false); // ไม่เหลือสิทธิ์ผู้ดูแลค้าง
    expect((await leaveBy(w.bee, w)).status).toBe(409); // bee กลายเป็นผู้ดูแลคนสุดท้าย
  });

  it("anonymous 401 · outsider 404", async () => {
    const w = await makeWorld();
    expect((await leaveBy({ client: new TestClient() }, w)).status).toBe(401);
    expect((await leaveBy(await signUp("Out"), w)).status).toBe(404);
  });

  it("posts, messages and karma stay; chat rooms of theirs disappear for them only", async () => {
    const { w, room1 } = await chatWorld();
    const cee = await addSenior(w, "Cee");
    const p = await cee.client.call(createPost, { method: "POST", body: { kind: "NORMAL", body: "โพสต์ของซี" }, ...P(w.poolId) });
    expect(p.status).toBe(201);
    const karmaBefore = await db.karmaEvent.count({ where: { memberId: cee.memberId } });
    expect(karmaBefore).toBeGreaterThan(0);
    await send(w.bee, room1.roomId, "ยังอยู่");
    await leaveBy(cee, w);
    expect(await db.post.count({ where: { authorId: cee.memberId } })).toBe(1);
    expect(await db.karmaEvent.count({ where: { memberId: cee.memberId } })).toBe(karmaBefore);
    expect((await listMessages(w.bee, room1.roomId)).body.messages).toHaveLength(1);
  });

  it("their open impersonation grants end (STOPPED) and their open missions are cancelled", async () => {
    const { w, room1 } = await chatWorld();
    const cee = await addSenior(w, "Cee");
    const g = await requestGrant(cee, w.poolId, room1.pairingId);
    await acceptGrant(w.bee, g.body.grant.id);
    const m = await cee.client.call(createPost, {
      method: "POST", ...P(w.poolId),
      body: { kind: "MISSION", body: "ช่วยหน่อย", mission: { title: "งาน", tag: "OTHER" } },
    });
    expect(m.status).toBe(201);

    expect((await leaveBy(cee, w)).status).toBe(200);
    const grant = await db.impersonationGrant.findUniqueOrThrow({ where: { id: g.body.grant.id } });
    expect([grant.status, grant.endReason, grant.activePairingId]).toEqual(["ENDED", "STOPPED", null]);
    const mission = await db.mission.findUniqueOrThrow({ where: { id: m.body.post.mission.id } });
    expect([mission.status, mission.cancelledById]).toEqual(["CANCELLED", cee.memberId]);
  });
});

describe("rejoining after leaving", () => {
  it("the same code brings the same member row back (ACTIVE, history kept); an active member still gets ALREADY_MEMBER", async () => {
    const w = await makeWorld();
    await leaveBy(w.j2, w);
    const again = await joinWith(w.j2.client, w.codes.junior);
    expect(again.status).toBe(201);
    expect(again.body.member).toMatchObject({ id: w.j2.memberId, role: "JUNIOR", isAdmin: false });
    expect((await row(w.j2.memberId)).status).toBe("ACTIVE");
    const twice = await joinWith(w.j2.client, w.codes.junior);
    expect([twice.status, twice.body.error.code]).toEqual([409, "ALREADY_MEMBER"]);
    expect((await w.j2.client.call(getPool, P(w.poolId))).status).toBe(200);
  });

  it("a returning senior must give an avatar again, and ex-admin comes back as a normal member", async () => {
    const w = await makeWorld();
    await w.admin.client.call(patchMember, { method: "PATCH", body: { isAdmin: true }, ...P(w.poolId, { memberId: String(w.bee.memberId) }) });
    await leaveBy(w.admin, w);
    const noAvatar = await w.admin.client.call((await import("@/app/api/pools/join/route")).POST, { method: "POST", body: { code: w.codes.senior } });
    expect(noAvatar.status).toBe(400);
    const back = await joinWith(w.admin.client, w.codes.senior, { avatarName: "กลับมา", avatarKey: "cat-1" });
    expect(back.body.member).toMatchObject({ role: "SENIOR", isAdmin: false, avatarName: "กลับมา" });
  });
});
