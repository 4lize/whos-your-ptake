import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as getTable, POST as pairRoute } from "@/app/api/pools/[poolId]/pairings/route";
import { POST as randomRoute } from "@/app/api/pools/[poolId]/pairings/random/route";
import { DELETE as unpairRoute } from "@/app/api/pools/[poolId]/pairings/[pairingId]/route";
import { resetDb } from "./helpers/db";
import { makeWorld, revealPool, signUp, startPool, joinWith } from "./helpers/world";

type World = Awaited<ReturnType<typeof makeWorld>>;
const P = (poolId: number, extra: Record<string, string> = {}) => ({ params: { poolId: String(poolId), ...extra } });
const pair = (w: World, who: { client: World["admin"]["client"] }, seniorId: number, juniorId: number) =>
  who.client.call(pairRoute, { ...P(w.poolId), method: "POST", body: { seniorId, juniorId } });

describe("pairing", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("random: every junior gets exactly one senior + a PAIR room with both members; observers are left out", async () => {
    const w = await makeWorld(); // seniors: admin, bee · juniors: j1, j2 · observer: obs
    const r = await w.admin.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    expect(r.status).toBe(200);
    expect(r.body.pairings).toHaveLength(2);
    expect(r.body.unpairedJuniors).toHaveLength(0);
    const juniors = r.body.pairings.map((p: { junior: { id: number } }) => p.junior.id).sort();
    expect(juniors).toEqual([w.j1.memberId, w.j2.memberId].sort());
    // 2 พี่ 2 น้อง → คนละ 1 (จำนวนต่างกัน ≤ 1 และไม่มีใครเหลือ)
    const seniors = r.body.pairings.map((p: { senior: { id: number } }) => p.senior.id);
    expect(new Set(seniors).size).toBe(2);

    const rooms = await db.chatRoom.findMany({ include: { members: true } });
    expect(rooms).toHaveLength(2);
    for (const room of rooms) {
      expect(room.type).toBe("PAIR");
      expect(room.members).toHaveLength(2);
    }
    const active = await db.pairing.findMany({ where: { activeJuniorId: { not: null } } });
    expect(active.every((p) => p.activeJuniorId === p.juniorId)).toBe(true);
  });

  it("random keeps existing pairs: only juniors without a pair are paired, with the emptiest senior", async () => {
    const w = await makeWorld(); // seniors: admin, bee · juniors: j1, j2
    expect((await pair(w, w.admin, w.bee.memberId, w.j1.memberId)).status).toBe(201);
    const before = await db.pairing.findMany({ include: { room: true } });

    const r = await w.admin.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    expect(r.status).toBe(200);
    const table = r.body.pairings.map((p: { senior: { id: number }; junior: { id: number } }) => [p.senior.id, p.junior.id]);
    expect(table).toEqual([
      [w.bee.memberId, w.j1.memberId],
      [w.admin.memberId, w.j2.memberId], // bee มีน้องแล้ว → คนที่ว่างได้ก่อน
    ]);
    const kept = await db.pairing.findUniqueOrThrow({ where: { id: before[0].id }, include: { room: true } });
    expect(kept).toEqual(before[0]);
  });

  it("random again with nobody waiting changes nothing; leftover seniors are listed", async () => {
    const w = await makeWorld();
    const extra = await signUp("Extra");
    await joinWith(extra.client, w.codes.senior); // 3 พี่ / 2 น้อง
    await w.admin.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    const ids = () => db.pairing.findMany({ select: { id: true, seniorId: true, juniorId: true }, orderBy: { id: "asc" } });
    const first = await ids();
    const r = await w.admin.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    expect(r.status).toBe(200);
    expect(r.body.pairings).toHaveLength(2);
    expect(r.body.unpairedSeniors).toHaveLength(1);
    expect(await ids()).toEqual(first);
    expect(await db.chatRoom.count()).toBe(2);
  });

  it("random is only allowed before the start (409 after start), and admin only", async () => {
    const w = await makeWorld();
    const notAdmin = await w.bee.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    expect(notAdmin.status).toBe(403);
    const outsider = await signUp("Out");
    expect((await outsider.client.call(randomRoute, { ...P(w.poolId), method: "POST" })).status).toBe(404);
    await startPool(w.poolId);
    const r = await w.admin.client.call(randomRoute, { ...P(w.poolId), method: "POST" });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("PAIRING_LOCKED");
  });

  it("manual: validates roles and membership", async () => {
    const w = await makeWorld();
    expect((await pair(w, w.admin, w.bee.memberId, w.j1.memberId)).status).toBe(201);
    expect((await pair(w, w.admin, w.j1.memberId, w.j2.memberId)).status).toBe(400); // พี่ไม่ใช่ SENIOR
    expect((await pair(w, w.admin, w.bee.memberId, w.bee.memberId)).status).toBe(400); // น้องไม่ใช่ JUNIOR
    expect((await pair(w, w.admin, w.bee.memberId, w.obs.memberId)).status).toBe(400); // ผู้ชมเป็นน้องไม่ได้
    expect((await pair(w, w.admin, w.bee.memberId, 99999)).status).toBe(404);
    expect((await pair(w, w.admin, w.bee.memberId, w.j1.memberId)).status).toBe(409); // จับซ้ำ
    expect((await pair(w, w.bee, w.bee.memberId, w.j2.memberId)).status).toBe(403); // ไม่ใช่ผู้ดูแล
  });

  it("manual move BEFORE start: old pairing and its room are deleted; junior keeps exactly one active pair", async () => {
    const w = await makeWorld();
    await pair(w, w.admin, w.bee.memberId, w.j1.memberId);
    const moved = await pair(w, w.admin, w.admin.memberId, w.j1.memberId);
    expect(moved.status).toBe(201);
    expect(await db.pairing.count({ where: { juniorId: w.j1.memberId } })).toBe(1);
    expect(await db.chatRoom.count()).toBe(1);
  });

  it("manual move AFTER start: old pair ends (history kept), room closes, active grants end PAIR_CHANGED", async () => {
    const w = await makeWorld();
    const first = await pair(w, w.admin, w.bee.memberId, w.j1.memberId);
    await startPool(w.poolId);
    const oldId = first.body.pairing.id as number;
    const grant = await db.impersonationGrant.create({
      data: {
        poolId: w.poolId, pairingId: oldId, impersonatorId: w.admin.memberId, status: "ACTIVE",
        activePairingId: oldId, acceptedAt: new Date(), expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    const moved = await pair(w, w.admin, w.admin.memberId, w.j1.memberId);
    expect(moved.status).toBe(201);

    const old = await db.pairing.findUniqueOrThrow({ where: { id: oldId }, include: { room: true } });
    expect(old.endedAt).not.toBeNull();
    expect(old.activeJuniorId).toBeNull();
    expect(old.room?.closedAt).not.toBeNull();
    const g = await db.impersonationGrant.findUniqueOrThrow({ where: { id: grant.id } });
    expect(g).toMatchObject({ status: "ENDED", endReason: "PAIR_CHANGED", activePairingId: null });
    expect(await db.pairing.count({ where: { juniorId: w.j1.memberId, activeJuniorId: { not: null } } })).toBe(1);
    expect(await db.pairing.count({ where: { juniorId: w.j1.memberId } })).toBe(2);
  });

  it("DB itself refuses a second active pairing for one junior", async () => {
    const w = await makeWorld();
    await pair(w, w.admin, w.bee.memberId, w.j1.memberId);
    await expect(
      db.pairing.create({
        data: { poolId: w.poolId, seniorId: w.admin.memberId, juniorId: w.j1.memberId, activeJuniorId: w.j1.memberId },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
  });

  it("unpair: deletes before start, ends after start, 409 when already ended or revealed, 404 when foreign", async () => {
    const w = await makeWorld();
    const a = await pair(w, w.admin, w.bee.memberId, w.j1.memberId);
    const del = await w.admin.client.call(unpairRoute, { ...P(w.poolId, { pairingId: String(a.body.pairing.id) }), method: "DELETE" });
    expect(del.status).toBe(204);
    expect(await db.pairing.count()).toBe(0);

    const b = await pair(w, w.admin, w.bee.memberId, w.j2.memberId);
    await startPool(w.poolId);
    const call = () => w.admin.client.call(unpairRoute, { ...P(w.poolId, { pairingId: String(b.body.pairing.id) }), method: "DELETE" });
    expect((await call()).status).toBe(204);
    expect(await db.pairing.count()).toBe(1); // ยังอยู่ แค่จบ
    expect((await call()).status).toBe(409);
    expect((await w.admin.client.call(unpairRoute, { ...P(w.poolId, { pairingId: "999" }), method: "DELETE" })).status).toBe(404);
    await revealPool(w.poolId);
    const c = await pair(w, w.admin, w.bee.memberId, w.j2.memberId);
    expect(c.status).toBe(409);
    expect(c.body.error.code).toBe("POOL_REVEALED");
  });

  it("table: admin sees it before reveal; others get 403 until reveal; unpaired people are listed", async () => {
    const w = await makeWorld();
    await pair(w, w.admin, w.bee.memberId, w.j1.memberId);
    const t = await w.admin.client.call(getTable, P(w.poolId));
    expect(t.status).toBe(200);
    expect(t.body.pairings).toHaveLength(1);
    expect(t.body.unpairedJuniors.map((m: { id: number }) => m.id)).toEqual([w.j2.memberId]);
    expect(t.body.unpairedSeniors.map((m: { id: number }) => m.id)).toEqual([w.admin.memberId]);
    for (const who of [w.bee, w.j1, w.obs]) expect((await who.client.call(getTable, P(w.poolId))).status).toBe(403);
    await revealPool(w.poolId);
    expect((await w.j1.client.call(getTable, P(w.poolId))).status).toBe(200);
  });
});
