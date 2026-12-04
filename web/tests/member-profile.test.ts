import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as profileRoute } from "@/app/api/pools/[poolId]/members/[memberId]/route";
import { resetDb, type TestClient } from "./helpers/db";
import { revealPool, signUp } from "./helpers/world";
import { chatWorld, send } from "./helpers/chat";

const profile = (who: { client: TestClient }, poolId: number, memberId: number | string) =>
  who.client.call(profileRoute, { params: { poolId: String(poolId), memberId: String(memberId) } });

describe("member profile", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("shows the real profile + score; a junior sees a senior's score as hidden until reveal", async () => {
    const { w, room1 } = await chatWorld();
    await send(w.bee, room1.roomId, "one point");

    const bySenior = await profile(w.admin, w.poolId, w.bee.memberId);
    expect(bySenior.status).toBe(200);
    expect(bySenior.body).toMatchObject({
      member: { id: w.bee.memberId, realName: "Real Bee", avatarName: "Moonlight", contact1: null },
      score: 1,
      hidden: false,
    });
    expect(JSON.stringify(bySenior.body)).not.toMatch(/email|passwordHash|@example/);

    const byJunior = await profile(w.j1, w.poolId, w.bee.memberId);
    expect(byJunior.body).toMatchObject({ member: { avatarName: null, avatarKey: null }, score: null, hidden: true });
    expect((await profile(w.j1, w.poolId, w.j2.memberId)).body).toMatchObject({ score: 0, hidden: false });
    expect((await profile(w.bee, w.poolId, w.bee.memberId)).body).toMatchObject({
      score: 1, member: { isMe: true },
    });

    await revealPool(w.poolId);
    expect((await profile(w.j1, w.poolId, w.bee.memberId)).body).toMatchObject({
      member: { avatarName: "Moonlight" }, score: 1, hidden: false,
    });
  });

  it("404 for unknown members, members of another pool, and for people outside the pool", async () => {
    const { w } = await chatWorld();
    const outsider = await signUp("Out");
    expect((await profile(outsider, w.poolId, w.bee.memberId)).status).toBe(404);
    expect((await profile(w.bee, w.poolId, 99999)).status).toBe(404);
    expect((await profile(w.bee, w.poolId, "me")).status).toBe(404);
    const other = await db.pool.create({
      data: { name: "x", startAt: new Date(), endAt: new Date(Date.now() + 1000), createdById: outsider.userId },
    });
    const foreign = await db.poolMember.create({
      data: { poolId: other.id, userId: outsider.userId, role: "SENIOR" },
    });
    expect((await profile(w.bee, w.poolId, foreign.id)).status).toBe(404);
  });
});
