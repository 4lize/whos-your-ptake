import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as hintsRoute } from "@/app/api/pools/[poolId]/hints/route";
import { GET as feed } from "@/app/api/pools/[poolId]/posts/route";
import { GET as missionsRoute } from "@/app/api/pools/[poolId]/missions/route";
import { GET as revealRoute } from "@/app/api/pools/[poolId]/reveal/route";
import { GET as roomsRoute } from "@/app/api/pools/[poolId]/rooms/route";
import { GET as grantsRoute } from "@/app/api/pools/[poolId]/grants/route";
import { GET as messagesRoute, POST as sendRoute } from "@/app/api/rooms/[roomId]/messages/route";
import { KARMA_RULES } from "@/lib/rules/karma";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, demoEmail, seedDemo } from "../prisma/seed-demo";
import { TestClient, resetDb } from "./helpers/db";
import { makePool, signUp } from "./helpers/world";

type Pools = { running: number; revealed: number };
let pools: Pools;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });
const R = (roomId: number) => ({ params: { roomId: String(roomId) } });

async function as(who: (typeof DEMO_ACCOUNTS)[number]["who"]) {
  const c = new TestClient();
  const r = await c.call(login, { method: "POST", body: { email: demoEmail(who), password: DEMO_PASSWORD } });
  expect(r.status).toBe(200);
  return c;
}
const rooms = async (c: TestClient, poolId: number) => (await c.call(roomsRoute, P(poolId))).body.rooms;
const messages = async (c: TestClient, roomId: number) =>
  (await c.call(messagesRoute, R(roomId))).body.messages as {
    body: string;
    isWhisper: boolean;
    impersonatedBy?: unknown;
    realSender?: unknown;
  }[];

const counts = async () => ({
  users: await db.user.count(),
  pools: await db.pool.count(),
  members: await db.poolMember.count(),
  messages: await db.message.count(),
  posts: await db.post.count(),
  karma: await db.karmaEvent.count(),
  grants: await db.impersonationGrant.count(),
});

describe("demo seed", () => {
  beforeAll(async () => {
    await resetDb();
    const result = await seedDemo(db);
    if (result.skipped) throw new Error("seed skipped on an empty database");
    pools = { running: result.pools[0].poolId, revealed: result.pools[1].poolId };
  });
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("every demo account can log in; the running pool has 3 seniors, 5 juniors, 1 observer, all juniors paired", async () => {
    for (const a of DEMO_ACCOUNTS) await as(a.who);
    const by = await db.poolMember.groupBy({ by: ["role"], where: { poolId: pools.running }, _count: { _all: true } });
    expect(Object.fromEntries(by.map((r) => [r.role, r._count._all]))).toEqual({ SENIOR: 3, JUNIOR: 5, OBSERVER: 1 });
    expect(await db.pairing.count({ where: { poolId: pools.running, activeJuniorId: { not: null } } })).toBe(5);
  });

  it("data obeys the game rules: daily caps, ids follow time inside each room, avatar names aren't real names", async () => {
    const grouped = await db.karmaEvent.groupBy({ by: ["memberId", "type", "dayKey"], _count: { _all: true } });
    for (const g of grouped) expect(g._count._all).toBeLessThanOrEqual(KARMA_RULES[g.type].dailyCap);

    const all = await db.message.findMany({ orderBy: [{ roomId: "asc" }, { id: "asc" }] });
    for (let i = 1; i < all.length; i++) {
      if (all[i].roomId !== all[i - 1].roomId) continue;
      expect(all[i].createdAt.getTime()).toBeGreaterThanOrEqual(all[i - 1].createdAt.getTime());
    }
    expect(all.filter((m) => m.grantId !== null && m.isWhisper)).toEqual([]);

    const users = await db.user.findMany();
    const names = new Set(users.flatMap((u) => [u.realName, u.nickname]));
    const avatars = await db.poolMember.findMany({ where: { avatarName: { not: null } } });
    expect(avatars.length).toBeGreaterThan(0);
    for (const m of avatars) expect(names.has(m.avatarName!)).toBe(false);
  });

  it("chat: the junior sees no impersonation marks, the impersonator no whispers, the owner sees both", async () => {
    const [fah, mew, ploy] = [await as("fah"), await as("mew"), await as("ploy")];
    const fahRoom = (await rooms(fah, pools.running))[0].id as number;

    const forFah = await messages(fah, fahRoom);
    expect(forFah.some((m) => m.isWhisper)).toBe(true);
    expect(forFah.some((m) => m.impersonatedBy || m.realSender)).toBe(false);

    const forMew = await messages(mew, fahRoom);
    expect(forMew.some((m) => m.isWhisper)).toBe(true);
    expect(forMew.filter((m) => m.impersonatedBy)).toHaveLength(2);

    expect((await rooms(ploy, pools.running)).map((r: { id: number }) => r.id)).toContain(fahRoom);
    const forPloy = await messages(ploy, fahRoom);
    expect(forPloy.length).toBeGreaterThan(0);
    expect(forPloy.some((m) => m.isWhisper)).toBe(false);
  });

  it("grants: one ACTIVE and one PENDING for ploy to see; ton has an EXPIRED one", async () => {
    const statuses = async (who: "ploy" | "ton") =>
      ((await (await as(who)).call(grantsRoute, P(pools.running))).body.grants as { status: string }[]).map(
        (g) => g.status,
      );
    expect((await statuses("ploy")).sort()).toEqual(["ACTIVE", "PENDING"]);
    expect((await statuses("ton")).sort()).toEqual(["EXPIRED", "PENDING"]);
  });

  it("missions exist in every status and stay hidden from juniors", async () => {
    const statuses = (await db.mission.findMany({ where: { post: { poolId: pools.running } } })).map((m) => m.status);
    expect(statuses.sort()).toEqual(["ACCEPTED", "CANCELLED", "CONFIRMED", "OPEN", "SUBMITTED"]);
    const fah = await as("fah");
    expect((await fah.call(missionsRoute, P(pools.running))).status).toBe(404);
    const kinds = (await fah.call(feed, P(pools.running))).body.posts.map((p: { kind: string }) => p.kind);
    expect(new Set(kinds)).toEqual(new Set(["NORMAL"]));
  });

  it("the live moment: fah has exactly 48 points, two messages unlock hint 1", async () => {
    const fah = await as("fah");
    const before = (await fah.call(hintsRoute, P(pools.running))).body;
    expect(before.score).toBe(48);
    expect(before.hints[0]).toMatchObject({ level: 1, written: true, unlocked: false });
    expect(before.hints[0]).not.toHaveProperty("body");

    const room = (await rooms(fah, pools.running))[0].id as number;
    for (const body of ["หนึ่ง", "สอง"]) {
      expect((await fah.call(sendRoute, { method: "POST", body: { body }, ...R(room) })).status).toBe(201);
    }
    const after = (await fah.call(hintsRoute, P(pools.running))).body;
    expect(after.score).toBe(50);
    expect(after.hints[0]).toMatchObject({ unlocked: true });
    expect(typeof after.hints[0].body).toBe("string");
  });

  it("the revealed pool shows pairs, a right and a wrong guess, and who impersonated", async () => {
    const r = await (await as("kwang")).call(revealRoute, P(pools.revealed));
    expect(r.status).toBe(200);
    expect(r.body.pairs).toHaveLength(2);
    expect(r.body.pairs.map((p: { guess: { correct: boolean } }) => p.guess.correct).sort()).toEqual([false, true]);
    expect(r.body.impersonations).toHaveLength(1);
    expect(r.body.impersonations[0].messageCount).toBe(2);
    // ข้อความย้อนหลังได้แต้มจริง (ไม่ได้ถูกตั้งเฉลยก่อนใส่ข้อมูล)
    expect(await db.karmaEvent.count({ where: { poolId: pools.revealed } })).toBeGreaterThan(0);
  });

  it("running it again changes nothing; --reset rebuilds the demo pools and keeps other people's data", async () => {
    const stranger = await signUp("Stranger");
    await makePool(stranger.client);
    const start = await counts();
    expect(await seedDemo(db)).toEqual({ skipped: true });
    expect(await counts()).toEqual(start);

    const again = await seedDemo(db, { reset: true });
    expect(again.skipped).toBe(false);
    const rebuilt = await counts();
    expect(rebuilt.users).toBe(start.users);
    expect(rebuilt.pools).toBe(start.pools);
    expect(rebuilt.members).toBe(start.members);
    expect(rebuilt.grants).toBe(start.grants);
    expect(rebuilt.messages).toBe(start.messages - 2); // 2 ข้อความที่ส่งสดในเทสต์ก่อนหน้าหายไปกับบ้านเก่า
    expect(await db.pool.count({ where: { name: "บ้านทดสอบ" } })).toBe(1);
  });
});
