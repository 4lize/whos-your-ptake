import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as getResult, POST as reveal } from "@/app/api/pools/[poolId]/reveal/route";
import { POST as unreveal } from "@/app/api/pools/[poolId]/unreveal/route";
import { GET as getPool } from "@/app/api/pools/[poolId]/route";
import { PUT as putGuess } from "@/app/api/pools/[poolId]/guess/route";
import { unrevealPool } from "@/lib/services/reveal";
import { TestClient, resetDb } from "./helpers/db";
import { chatWorld, send } from "./helpers/chat";
import { acceptGrant, addSenior, listGrants, requestGrant } from "./helpers/grants";
import { signUp } from "./helpers/world";

const HOUR = 3_600_000;
const P = (poolId: number) => ({ params: { poolId: String(poolId) } });

type W = Awaited<ReturnType<typeof chatWorld>>["w"];
const press = (c: TestClient, w: W) =>
  c.call(reveal, { method: "POST", body: { confirmName: "บ้านทดสอบ" }, ...P(w.poolId) });
const back = (c: TestClient, w: W, body?: unknown) =>
  c.call(unreveal, { method: "POST", ...(body === undefined ? {} : { body }), ...P(w.poolId) });
const poolRow = (w: W) => db.pool.findUniqueOrThrow({ where: { id: w.poolId } });
/** เฉลยอัตโนมัติ: เลยเวลาสิ้นสุดแล้ว */
const pastEnd = (w: W) => db.pool.update({ where: { id: w.poolId }, data: { endAt: new Date(Date.now() - HOUR) } });

beforeEach(resetDb);
afterAll(async () => {
  await resetDb();
  await db.$disconnect();
});

describe("POST /api/pools/:poolId/unreveal", () => {
  it("admin only: others 403, outsider 404, anonymous 401", async () => {
    const { w } = await chatWorld();
    await press(w.admin.client, w);
    for (const who of [w.bee, w.j1, w.obs]) expect((await back(who.client, w)).status).toBe(403);
    expect((await back((await signUp("Out")).client, w)).status).toBe(404);
    expect((await back(new TestClient(), w)).status).toBe(401);
    expect((await poolRow(w)).revealedAt).not.toBeNull();
  });

  it("a pool that is not revealed → 409 NOT_REVEALED", async () => {
    const { w } = await chatWorld();
    const r = await back(w.admin.client, w);
    expect([r.status, r.body.error.code]).toEqual([409, "NOT_REVEALED"]);
  });

  it("manual reveal → unreveal (no body): phase RUNNING again, result page closes, endAt untouched", async () => {
    const { w } = await chatWorld();
    const endBefore = (await poolRow(w)).endAt;
    await press(w.admin.client, w);
    expect((await w.j1.client.call(getResult, P(w.poolId))).status).toBe(200);

    const r = await back(w.admin.client, w);
    expect(r.status).toBe(200);
    expect(r.body.pool).toMatchObject({ phase: "RUNNING", revealedAt: null });
    expect((await poolRow(w)).endAt).toEqual(endBefore);
    expect((await w.j1.client.call(getPool, P(w.poolId))).body.pool.phase).toBe("RUNNING");
    const res = await w.j1.client.call(getResult, P(w.poolId));
    expect([res.status, res.body.error.code]).toEqual([409, "NOT_REVEALED"]);
  });

  it("the admin can reveal again after un-revealing (new revealedAt)", async () => {
    const { w } = await chatWorld();
    await press(w.admin.client, w);
    await back(w.admin.client, w);
    const again = await press(w.admin.client, w);
    expect(again.status).toBe(200);
    expect(again.body.pool.phase).toBe("REVEALED");
  });

  it("automatic reveal (endAt passed): needs a new future endAt, else 400", async () => {
    const { w } = await chatWorld();
    await pastEnd(w);
    const none = await back(w.admin.client, w);
    expect([none.status, none.body.error.code]).toEqual([400, "END_REQUIRED"]);
    const past = await back(w.admin.client, w, { endAt: new Date(Date.now() - 1000).toISOString() });
    expect([past.status, past.body.error.code]).toEqual([400, "END_IN_PAST"]);
    const beforeStart = await back(w.admin.client, w, { endAt: new Date(Date.now() + 1000).toISOString() });
    // startAt ของ chatWorld เป็นเมื่อวาน → +1 วินาทีถือว่าหลังเริ่ม จึงผ่าน: ตั้ง startAt ไปอนาคตเพื่อทดสอบช่วงผิด
    expect(beforeStart.status).toBe(200);

    await resetDb();
    const { w: w2 } = await chatWorld();
    await db.pool.update({
      where: { id: w2.poolId },
      data: { startAt: new Date(Date.now() + 10 * HOUR), endAt: new Date(Date.now() - HOUR) },
    });
    const bad = await back(w2.admin.client, w2, { endAt: new Date(Date.now() + 5 * HOUR).toISOString() });
    expect([bad.status, bad.body.error.code]).toEqual([400, "BAD_DATES"]);
    expect((await poolRow(w2)).endAt.getTime()).toBeLessThan(Date.now()); // ไม่มีอะไรถูกเขียน
  });

  it("automatic reveal + new future endAt → 200, endAt saved, phase RUNNING", async () => {
    const { w } = await chatWorld();
    await pastEnd(w);
    expect((await w.j1.client.call(getPool, P(w.poolId))).body.pool.phase).toBe("REVEALED");
    const newEnd = new Date(Date.now() + 48 * HOUR);
    const r = await back(w.admin.client, w, { endAt: newEnd.toISOString() });
    expect(r.status).toBe(200);
    expect(r.body.pool).toMatchObject({ phase: "RUNNING", endAt: newEnd.toISOString() });
    expect((await poolRow(w)).endAt).toEqual(newEnd);
  });

  it("manual reveal with endAt also passed: both are cleared by one call; manual reveal + body endAt moves endAt", async () => {
    const { w } = await chatWorld();
    await press(w.admin.client, w);
    await pastEnd(w);
    expect((await back(w.admin.client, w)).status).toBe(400); // revealedAt ถูกเก็บไว้ ยังเฉลยอยู่
    expect((await poolRow(w)).revealedAt).not.toBeNull();
    const newEnd = new Date(Date.now() + 24 * HOUR);
    const r = await back(w.admin.client, w, { endAt: newEnd.toISOString() });
    expect(r.status).toBe(200);
    expect(await poolRow(w)).toMatchObject({ revealedAt: null, endAt: newEnd });

    await resetDb();
    const { w: w2 } = await chatWorld();
    await press(w2.admin.client, w2);
    const moved = new Date(Date.now() + 5 * 24 * HOUR);
    expect((await back(w2.admin.client, w2, { endAt: moved.toISOString() })).status).toBe(200);
    expect((await poolRow(w2)).endAt).toEqual(moved);
  });

  it("bad body: endAt not an ISO date → 400; extra fields → 400", async () => {
    const { w } = await chatWorld();
    await press(w.admin.client, w);
    expect((await back(w.admin.client, w, { endAt: "tomorrow" })).status).toBe(400);
    expect((await back(w.admin.client, w, { revealedAt: null })).status).toBe(400);
    expect((await poolRow(w)).revealedAt).not.toBeNull();
  });

  it("race: a second un-reveal that still holds the old row gets 409 NOT_REVEALED", async () => {
    const { w } = await chatWorld();
    await press(w.admin.client, w);
    const stale = await poolRow(w);
    await unrevealPool(db, stale, {}, new Date());
    await expect(unrevealPool(db, stale, {}, new Date())).rejects.toMatchObject({ status: 409, code: "NOT_REVEALED" });
  });
});

describe("what an un-reveal keeps and what stays ended", () => {
  it("grants ended by the reveal stay ended (row ENDED/REVEAL, slot freed); a new request is possible", async () => {
    const { w, room1 } = await chatWorld();
    const carol = await addSenior(w, "Carol");
    const req = await requestGrant(carol, w.poolId, room1.pairingId);
    expect(req.status).toBe(201);
    const ok = await acceptGrant(w.bee, req.body.grant.id);
    expect(ok.body.grant.status).toBe("ACTIVE");
    const pending = await requestGrant(await addSenior(w, "Dave"), w.poolId, room1.pairingId); // คำขอค้างอีกอัน
    expect(pending.status).toBe(201);

    await press(w.admin.client, w);
    expect((await back(w.admin.client, w)).status).toBe(200);

    const rows = await db.impersonationGrant.findMany({ orderBy: { id: "asc" } });
    expect(rows.map((r) => [r.status, r.endReason, r.activePairingId])).toEqual([
      ["ENDED", "REVEAL", null],
      ["ENDED", "REVEAL", null],
    ]);
    expect(rows[0].endedAt).not.toBeNull();
    const list = await listGrants(carol, w.poolId);
    expect(list.body.grants[0]).toMatchObject({ status: "ENDED", endReason: "REVEAL" });
    // เขียนแทนพี่ไม่ได้อีก
    const s = await send(carol, room1.roomId, "สวมรอยต่อ");
    expect(s.status).toBeGreaterThanOrEqual(400);
    // ขอใหม่ได้
    expect((await requestGrant(carol, w.poolId, room1.pairingId)).status).toBe(201);
  });

  it("a grant that had already expired by itself keeps reason EXPIRED (not REVEAL)", async () => {
    const { w, room1 } = await chatWorld();
    const carol = await addSenior(w, "Carol");
    const req = await requestGrant(carol, w.poolId, room1.pairingId);
    await acceptGrant(w.bee, req.body.grant.id);
    const longAgo = new Date(Date.now() - 30 * HOUR);
    await db.impersonationGrant.update({
      where: { id: req.body.grant.id },
      data: { acceptedAt: longAgo, expiresAt: new Date(longAgo.getTime() + 24 * HOUR) },
    });
    await press(w.admin.client, w);
    await back(w.admin.client, w);
    const row = await db.impersonationGrant.findUniqueOrThrow({ where: { id: req.body.grant.id } });
    expect([row.status, row.endReason, row.activePairingId]).toEqual(["ENDED", "EXPIRED", null]);
  });

  it("guesses, hints and karma stay exactly as they were; guess is editable again", async () => {
    const { w, room1 } = await chatWorld();
    const g = await w.j1.client.call(putGuess, { method: "PUT", body: { seniorId: w.bee.memberId }, ...P(w.poolId) });
    expect(g.status).toBe(200);
    await send(w.bee, room1.roomId, "สวัสดี");
    await db.hint.create({ data: { pairingId: room1.pairingId, level: 1, body: "ใบ้" } });
    const snap = async () => ({
      karma: await db.karmaEvent.findMany({ orderBy: { id: "asc" } }),
      guess: await db.guess.findMany(),
      hints: await db.hint.findMany(),
      messages: await db.message.count(),
    });
    const before = await snap();
    expect(before.karma.length).toBeGreaterThan(0);

    await press(w.admin.client, w);
    await back(w.admin.client, w);
    expect(await snap()).toEqual(before);
    const again = await w.j1.client.call(putGuess, { method: "PUT", body: { seniorId: w.admin.memberId }, ...P(w.poolId) });
    expect(again.status).toBe(200);
  });
});
