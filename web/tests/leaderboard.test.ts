import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as leaderboard } from "@/app/api/pools/[poolId]/leaderboard/route";
import { bangkokDayKey } from "@/lib/rules/time";
import { TestClient, resetDb } from "./helpers/db";
import { joinWith, makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
const board = (c: TestClient, w: { poolId: number }) => c.call(leaderboard, { params: { poolId: String(w.poolId) } });

let sourceSeq = 20_000;
async function give(poolId: number, memberId: number, points: number) {
  await db.karmaEvent.create({
    data: { poolId, memberId, points, type: "MESSAGE", sourceId: sourceSeq++, dayKey: bangkokDayKey(new Date()) },
  });
}
async function addSenior(w: World, nickname: string) {
  const s = await signUp(nickname);
  const r = await joinWith(s.client, w.codes.senior);
  expect(r.status).toBeLessThan(300);
  return { ...s, memberId: r.body.member.id as number };
}
type Row = { rank: number; score: number; member: { memberId: number; nickname: string; isMe: boolean } };
const short = (rows: Row[]) => rows.map((r) => [r.member.nickname, r.rank, r.score]);

describe("GET /leaderboard", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("ranks seniors by total score (0 included, ties share a rank) and never ranks juniors or observers", async () => {
    const w = await makeWorld();
    await startPool(w.poolId);
    const cat = await addSenior(w, "Cat");
    const dan = await addSenior(w, "Dan");
    await give(w.poolId, w.bee.memberId, 5);
    await give(w.poolId, w.bee.memberId, 25);
    await give(w.poolId, w.admin.memberId, 10);
    await give(w.poolId, cat.memberId, 10);
    await give(w.poolId, w.j1.memberId, 999); // น้องไม่ติดตารางพี่

    const r = await board(w.bee.client, w);
    expect(r.status).toBe(200);
    expect(short(r.body.top)).toEqual([
      ["Bee", 1, 30],
      ["Admin", 2, 10],
      ["Cat", 2, 10],
      ["Dan", 4, 0],
    ]);
    expect(r.body.me).toEqual({ rank: 1, score: 30 });
    expect(r.body.top.map((x: Row) => x.member.isMe)).toEqual([true, false, false, false]);
    expect((await board(dan.client, w)).body.me).toEqual({ rank: 4, score: 0 });
  });

  it("shows real names only — no avatar, no email, no password hash", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.bee.memberId }, data: { avatarName: "Moonlight", avatarKey: "cat" } });
    const r = await board(w.bee.client, w);
    expect(Object.keys(r.body.top[0]).sort()).toEqual(["member", "rank", "score"]);
    expect(Object.keys(r.body.top[0].member).sort()).toEqual(["isMe", "memberId", "nickname", "photoKey", "realName"]);
    expect(r.body.top.map((x: { member: { realName: string } }) => x.member.realName)).toContain("Real Bee");
    expect(JSON.stringify(r.body)).not.toMatch(/Moonlight|avatar|@example|passwordHash/);
  });

  it("returns only the top 10, but my own rank even when I'm below it", async () => {
    const w = await makeWorld(); // พี่ 2 คน: Admin, Bee
    const more = [];
    for (let i = 0; i < 10; i++) more.push(await addSenior(w, `S${i}`));
    for (const [i, s] of more.entries()) await give(w.poolId, s.memberId, 100 - i);
    await give(w.poolId, w.admin.memberId, 50);

    const r = await board(w.bee.client, w);
    expect(r.body.top).toHaveLength(10);
    expect(r.body.top[0]).toMatchObject({ rank: 1, score: 100 });
    expect(r.body.top[9]).toMatchObject({ rank: 10, score: 91 });
    expect(r.body.me).toEqual({ rank: 12, score: 0 });
  });

  it("junior: 403 before reveal, 200 after · observer: 200 with me = null", async () => {
    const w = await makeWorld();
    const before = await board(w.j1.client, w);
    expect(before.status).toBe(403);
    expect(before.body.error.code).toBe("LEADERBOARD_HIDDEN");
    await startPool(w.poolId);
    expect((await board(w.j1.client, w)).status).toBe(403);

    const o = await board(w.obs.client, w);
    expect(o.status).toBe(200);
    expect(o.body.me).toBeNull();
    expect(o.body.top).toHaveLength(2);

    await revealPool(w.poolId);
    const after = await board(w.j1.client, w);
    expect(after.status).toBe(200);
    expect(after.body.me).toBeNull();
  });

  it("junior is let in once endAt has passed, without anyone pressing reveal", async () => {
    const w = await makeWorld();
    await db.pool.update({
      where: { id: w.poolId },
      data: { startAt: new Date(Date.now() - 2000), endAt: new Date(Date.now() - 1000) },
    });
    expect((await board(w.j1.client, w)).status).toBe(200);
  });

  it("scoped to this pool: other pools' seniors and non-active members don't appear · outsider 404 · anonymous 401", async () => {
    const w = await makeWorld();
    const cat = await addSenior(w, "Cat");
    await give(w.poolId, cat.memberId, 500);
    const status = await db.poolMember.findUniqueOrThrow({ where: { id: cat.memberId }, select: { status: true } });
    expect(status.status).toBe("ACTIVE");
    await db.poolMember.update({ where: { id: cat.memberId }, data: { status: "LEFT" } });

    const outsider = await signUp("Out");
    const other = await makePool(outsider.client, { name: "บ้านอื่น" });
    await give(other.poolId, other.memberId, 700);

    const r = await board(w.bee.client, w);
    expect(r.body.top.map((x: Row) => x.member.nickname).sort()).toEqual(["Admin", "Bee"]);
    expect((await board(outsider.client, w)).status).toBe(404);
    expect((await board(cat.client, w)).status).toBe(404);
    expect((await board(new TestClient(), w)).status).toBe(401);
  });
});
