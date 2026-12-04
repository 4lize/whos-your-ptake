import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as feed, POST as createPost } from "@/app/api/pools/[poolId]/posts/route";
import { GET as listMissions } from "@/app/api/pools/[poolId]/missions/route";
import { POST as interest } from "@/app/api/missions/[missionId]/interest/route";
import { POST as accept } from "@/app/api/missions/[missionId]/accept/route";
import { POST as submit } from "@/app/api/missions/[missionId]/submit/route";
import { POST as confirm } from "@/app/api/missions/[missionId]/confirm/route";
import { POST as cancel } from "@/app/api/missions/[missionId]/cancel/route";
import { TestClient, resetDb } from "./helpers/db";
import { joinWith, makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });
const M = (missionId: number) => ({ params: { missionId: String(missionId) } });

const normal = (body = "สวัสดีทุกคน") => ({ kind: "NORMAL", body });
const mission = (title = "ฝากซื้อกาแฟ", tag = "DELIVERY") => ({
  kind: "MISSION",
  body: "ช่วยเอาของไปส่งหน่อย",
  mission: { title, tag },
});

async function post(c: TestClient, w: World, body: unknown) {
  return c.call(createPost, { method: "POST", body, ...P(w.poolId) });
}
const postMission = async (c: TestClient, w: World, over: Partial<ReturnType<typeof mission>> = {}) => {
  const r = await post(c, w, { ...mission(), ...over });
  expect(r.status).toBe(201);
  return r.body.post.mission.id as number;
};
const score = async (memberId: number) =>
  (await db.karmaEvent.aggregate({ where: { memberId }, _sum: { points: true } }))._sum.points ?? 0;

describe("posts", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("a junior posts a normal post → 201, +2 karma, appears in the feed with the author's name only", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const r = await post(w.j1.client, w, normal());
    expect(r.status).toBe(201);
    expect(r.body.post).toMatchObject({ kind: "NORMAL", body: "สวัสดีทุกคน", mission: null });
    expect(r.body.post.author).toMatchObject({ memberId: w.j1.memberId, realName: "Real Jun1" });
    expect(r.body.karma).toEqual({ awarded: true, points: 2 });
    expect(await score(w.j1.memberId)).toBe(2);

    const f = await w.j2.client.call(feed, P(w.poolId));
    expect(f.status).toBe(200);
    expect(f.body.posts).toHaveLength(1);
    const text = JSON.stringify(f.body);
    expect(text).not.toContain("passwordHash");
    expect(text).not.toContain("@example.com");
  });

  it("mission posts are visible to seniors only — juniors and observers never see them in the feed", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    await postMission(w.bee.client, w);
    await post(w.bee.client, w, normal("โพสต์ธรรมดา"));
    const seniorFeed = await w.admin.client.call(feed, P(w.poolId));
    expect(seniorFeed.body.posts.map((p: { kind: string }) => p.kind).sort()).toEqual(["MISSION", "NORMAL"]);
    for (const who of [w.j1, w.obs]) {
      const f = await who.client.call(feed, P(w.poolId));
      expect(f.status).toBe(200);
      expect(f.body.posts.map((p: { kind: string }) => p.kind)).toEqual(["NORMAL"]);
    }
  });

  it("who may post: junior can't post a mission (403), observer can't post at all (403)", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    expect((await post(w.j1.client, w, mission())).status).toBe(403);
    expect((await post(w.obs.client, w, normal())).status).toBe(403);
    expect((await post(w.obs.client, w, mission())).status).toBe(403);
    expect(await db.post.count()).toBe(0);
  });

  it("validation → 400: empty body, mission without details, title over 80 chars, unknown kind, bad tag", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const bad = [
      normal("   "),
      { kind: "MISSION", body: "x" },
      mission("ก".repeat(81)),
      mission("ok", "WRONG"),
      { kind: "OTHER", body: "x" },
      { body: "no kind" },
    ];
    for (const b of bad) expect((await post(w.bee.client, w, b)).status).toBe(400);
  });

  it("before the start: normal posts work but earn nothing; a mission post is 409", async () => {
    const w = await makeWorld(); // UPCOMING
    const r = await post(w.j1.client, w, normal());
    expect(r.status).toBe(201);
    expect(r.body.karma).toMatchObject({ awarded: false, reason: "PHASE" });
    expect((await post(w.bee.client, w, mission())).status).toBe(409);
  });

  it("auth: not logged in → 401, not a member of that pool → 404", async () => {
    const w = await makeWorld();
    expect((await new TestClient().call(feed, P(w.poolId))).status).toBe(401);
    const stranger = await signUp("Stranger");
    expect((await stranger.client.call(feed, P(w.poolId))).status).toBe(404);
    expect((await post(stranger.client, w, normal())).status).toBe(404);
  });

  it("feed: newest first, cursor pages cover every post exactly once", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    for (let i = 1; i <= 5; i++) await post(w.j1.client, w, normal(`โพสต์ ${i}`));
    const seen: string[] = [];
    let cursor: number | null = null;
    for (let page = 0; page < 5; page++) {
      const path: string = `/x?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const r = await w.j2.client.call(feed, { ...P(w.poolId), path });
      expect(r.status).toBe(200);
      seen.push(...r.body.posts.map((p: { body: string }) => p.body));
      cursor = r.body.nextCursor;
      if (!cursor) break;
    }
    expect(seen).toEqual(["โพสต์ 5", "โพสต์ 4", "โพสต์ 3", "โพสต์ 2", "โพสต์ 1"]);
    const bad = await w.j2.client.call(feed, { ...P(w.poolId), path: "/x?limit=500" });
    expect(bad.status).toBe(400);
  });
});

describe("missions", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  async function running() {
    const w = await makeWorld();
    await startPool(w.poolId);
    return w;
  }

  it("a junior gets 404 on every mission route — the mission is invisible, not forbidden", async () => {
    const w = await running();
    const id = await postMission(w.bee.client, w);
    const j = w.j1.client;
    expect((await j.call(listMissions, P(w.poolId))).status).toBe(404);
    expect((await w.obs.client.call(listMissions, P(w.poolId))).status).toBe(404);
    for (const route of [interest, accept, submit, confirm, cancel]) {
      expect((await j.call(route, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) })).status).toBe(404);
    }
    expect((await j.call(interest, { method: "POST", ...M(999999) })).status).toBe(404);
  });

  it("happy path: interest → accept → submit → confirm gives +25 to both; confirming twice is 409", async () => {
    const w = await running();
    const id = await postMission(w.admin.client, w);
    const i = await w.bee.client.call(interest, { method: "POST", ...M(id) });
    expect(i.status).toBe(200);
    expect(i.body.mission).toMatchObject({ status: "OPEN", iAmInterested: true });
    // the owner sees candidates, the candidate doesn't
    const asOwner = await w.admin.client.call(listMissions, { ...P(w.poolId), path: "/x?view=asked" });
    expect(asOwner.body.missions[0].candidates.map((c: { memberId: number }) => c.memberId)).toEqual([w.bee.memberId]);
    expect(i.body.mission.candidates).toBeUndefined();

    const a = await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) });
    expect(a.body.mission).toMatchObject({ status: "ACCEPTED", doer: { memberId: w.bee.memberId } });
    const s = await w.bee.client.call(submit, { method: "POST", ...M(id) });
    expect(s.body.mission.status).toBe("SUBMITTED");
    const c = await w.admin.client.call(confirm, { method: "POST", ...M(id) });
    expect(c.status).toBe(200);
    expect(c.body.mission.status).toBe("CONFIRMED");
    expect(c.body.karma).toEqual({ giver: { awarded: true, points: 25 }, doer: { awarded: true, points: 25 } });
    expect(await score(w.admin.memberId)).toBe(25 + 2); // +2 for the mission post itself
    expect(await score(w.bee.memberId)).toBe(25);
    const again = await w.admin.client.call(confirm, { method: "POST", ...M(id) });
    expect(again.status).toBe(409);
    expect(await score(w.bee.memberId)).toBe(25);
  });

  it("two parallel confirms: exactly one wins, karma is given once", async () => {
    const w = await running();
    const id = await postMission(w.admin.client, w);
    await w.bee.client.call(interest, { method: "POST", ...M(id) });
    await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) });
    await w.bee.client.call(submit, { method: "POST", ...M(id) });
    const rs = await Promise.all([
      w.admin.client.call(confirm, { method: "POST", ...M(id) }),
      w.admin.client.call(confirm, { method: "POST", ...M(id) }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await score(w.bee.memberId)).toBe(25);
  });

  it("only the right person can press each button (403), and only from the right status (409)", async () => {
    const w = await running();
    const c3 = await signUp("Cee");
    const rc3 = await joinWith(c3.client, w.codes.senior);
    const c3Member = rc3.body.member.id as number;
    const id = await postMission(w.admin.client, w);
    // owner can't show interest in own mission; non-owner can't accept
    expect((await w.admin.client.call(interest, { method: "POST", ...M(id) })).status).toBe(403);
    await w.bee.client.call(interest, { method: "POST", ...M(id) });
    expect((await w.bee.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) })).status).toBe(403);
    // accept someone who never showed interest → 409
    expect((await w.admin.client.call(accept, { method: "POST", body: { doerId: c3Member }, ...M(id) })).status).toBe(409);
    expect((await w.admin.client.call(accept, { method: "POST", body: { doerId: w.j1.memberId }, ...M(id) })).status).toBe(409);
    expect((await w.admin.client.call(accept, { method: "POST", body: {}, ...M(id) })).status).toBe(400);
    // submit/confirm too early
    expect((await w.bee.client.call(submit, { method: "POST", ...M(id) })).status).toBe(403); // not doer yet
    expect((await w.admin.client.call(confirm, { method: "POST", ...M(id) })).status).toBe(409);
    await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) });
    // a second accept → 409 (already accepted), the doer can't confirm, others can't submit
    expect((await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) })).status).toBe(409);
    expect((await c3.client.call(submit, { method: "POST", ...M(id) })).status).toBe(403);
    await w.bee.client.call(submit, { method: "POST", ...M(id) });
    expect((await w.bee.client.call(confirm, { method: "POST", ...M(id) })).status).toBe(403);
    expect((await c3.client.call(cancel, { method: "POST", ...M(id) })).status).toBe(403);
  });

  it("cancel: owner (any open stage) or doer, takes effect at once, can't be undone", async () => {
    const w = await running();
    // owner cancels while OPEN
    const a = await postMission(w.admin.client, w);
    expect((await w.bee.client.call(cancel, { method: "POST", ...M(a) })).status).toBe(403);
    expect((await w.admin.client.call(cancel, { method: "POST", ...M(a) })).body.mission.status).toBe("CANCELLED");
    expect((await w.admin.client.call(cancel, { method: "POST", ...M(a) })).status).toBe(409);
    expect((await w.bee.client.call(interest, { method: "POST", ...M(a) })).status).toBe(409);
    // doer cancels while ACCEPTED
    const b = await postMission(w.admin.client, w);
    await w.bee.client.call(interest, { method: "POST", ...M(b) });
    await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(b) });
    const c = await w.bee.client.call(cancel, { method: "POST", ...M(b) });
    expect(c.body.mission).toMatchObject({ status: "CANCELLED" });
    expect((await db.mission.findUniqueOrThrow({ where: { id: b } })).cancelledById).toBe(w.bee.memberId);
    // can't cancel a confirmed mission
    const d = await postMission(w.admin.client, w);
    await w.bee.client.call(interest, { method: "POST", ...M(d) });
    await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(d) });
    await w.bee.client.call(submit, { method: "POST", ...M(d) });
    await w.admin.client.call(confirm, { method: "POST", ...M(d) });
    expect((await w.admin.client.call(cancel, { method: "POST", ...M(d) })).status).toBe(409);
    expect(await score(w.bee.memberId)).toBe(25);
  });

  it("the same owner–doer pair earns mission karma once per Thai day", async () => {
    const w = await running();
    const doOne = async () => {
      const id = await postMission(w.admin.client, w);
      await w.bee.client.call(interest, { method: "POST", ...M(id) });
      await w.admin.client.call(accept, { method: "POST", body: { doerId: w.bee.memberId }, ...M(id) });
      await w.bee.client.call(submit, { method: "POST", ...M(id) });
      return w.admin.client.call(confirm, { method: "POST", ...M(id) });
    };
    const first = await doOne();
    expect(first.body.karma.doer.awarded).toBe(true);
    const second = await doOne();
    expect(second.status).toBe(200);
    expect(second.body.mission.status).toBe("CONFIRMED");
    expect(second.body.karma).toEqual({
      giver: { awarded: false, points: 0, reason: "PAIR_LIMIT" },
      doer: { awarded: false, points: 0, reason: "PAIR_LIMIT" },
    });
    expect(await score(w.bee.memberId)).toBe(25);
  });

  it("not while the pool isn't RUNNING (after reveal → 409, nothing changes)", async () => {
    const w = await running();
    const id = await postMission(w.admin.client, w);
    await revealPool(w.poolId);
    for (const [route, body] of [[interest, undefined], [cancel, undefined], [accept, { doerId: w.bee.memberId }]] as const) {
      const actor = route === interest ? w.bee : w.admin;
      expect((await actor.client.call(route, { method: "POST", body, ...M(id) })).status).toBe(409);
    }
    expect((await db.mission.findUniqueOrThrow({ where: { id } })).status).toBe("OPEN");
  });

  it("list views: open = others' open missions, asked = mine, taken = I'm the doer", async () => {
    const w = await running();
    const mine = await postMission(w.admin.client, w, { mission: { title: "ของแอดมิน", tag: "OTHER" } });
    const theirs = await postMission(w.bee.client, w, { mission: { title: "ของบี", tag: "DELIVERY" } });
    const ids = (r: { body: { missions: { id: number }[] } }) => r.body.missions.map((m) => m.id);
    const q = (view: string) => ({ ...P(w.poolId), path: `/x?view=${view}` });
    expect(ids(await w.admin.client.call(listMissions, q("open")))).toEqual([theirs]);
    expect(ids(await w.admin.client.call(listMissions, q("asked")))).toEqual([mine]);
    expect(ids(await w.admin.client.call(listMissions, q("taken")))).toEqual([]);
    await w.admin.client.call(interest, { method: "POST", ...M(theirs) });
    await w.bee.client.call(accept, { method: "POST", body: { doerId: w.admin.memberId }, ...M(theirs) });
    expect(ids(await w.admin.client.call(listMissions, q("taken")))).toEqual([theirs]);
    expect((await w.admin.client.call(listMissions, q("nope"))).status).toBe(400);
    // default view = open
    expect(ids(await w.bee.client.call(listMissions, P(w.poolId)))).toEqual([mine]);
  });

  it("another pool's senior gets 404", async () => {
    const w = await running();
    const id = await postMission(w.admin.client, w);
    const outsider = await signUp("Outsider");
    const other = await makePool(outsider.client);
    expect(other.poolId).not.toBe(w.poolId);
    expect((await outsider.client.call(interest, { method: "POST", ...M(id) })).status).toBe(404);
    expect((await outsider.client.call(listMissions, P(w.poolId))).status).toBe(404);
  });
});
