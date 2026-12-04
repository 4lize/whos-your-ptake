import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getRoomAccess } from "@/lib/policies/room-access";
import { resetDb } from "./helpers/db";
import { makeWorld, revealPool, signUp } from "./helpers/world";
import { chatWorld, getRoom, karmaOf, listMessages, listRooms, pairUp, send } from "./helpers/chat";
import {
  acceptGrant, addSenior, declineGrant, endGrant, listGrants, requestGrant,
} from "./helpers/grants";

const HOUR = 3_600_000;
const past = () => new Date(Date.now() - 1000);

/** บ้านกำลังเล่น + พี่ Cee (คนขอสวมรอย) ขอห้องของ bee↔j1 */
async function pendingWorld() {
  const base = await chatWorld();
  const cee = await addSenior(base.w, "Cee");
  const r = await requestGrant(cee, base.w.poolId, base.room1.pairingId);
  if (r.status !== 201) throw new Error(`request failed: ${JSON.stringify(r.body)}`);
  return { ...base, cee, grantId: r.body.grant.id as number };
}

async function activeWorld() {
  const base = await pendingWorld();
  const r = await acceptGrant(base.w.bee, base.grantId);
  if (r.status !== 200) throw new Error(`accept failed: ${JSON.stringify(r.body)}`);
  return base;
}

describe("impersonation", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("request → PENDING: both sides see it, and it opens no door yet", async () => {
    const { w, cee, room1, grantId } = await pendingWorld();
    const asGranter = await listGrants(w.bee, w.poolId, "granter");
    expect(asGranter.status).toBe(200);
    expect(asGranter.body.grants).toMatchObject([
      { id: grantId, status: "PENDING", myPart: "GRANTER", impersonator: { nickname: "Cee" }, roomId: room1.roomId },
    ]);
    const asImp = await listGrants(cee, w.poolId, "impersonator");
    expect(asImp.body.grants).toMatchObject([
      { id: grantId, myPart: "IMPERSONATOR", roomId: null, junior: { nickname: "Jun1" }, avatar: { avatarName: "Moonlight" } },
    ]);
    expect((await listGrants(w.bee, w.poolId, "impersonator")).body.grants).toEqual([]);
    expect((await listGrants(w.admin, w.poolId)).body.grants).toEqual([]); // ผู้ดูแลไม่เห็นของคนอื่น
    expect((await listGrants(w.j1, w.poolId)).status).toBe(403);
    expect((await listGrants(w.obs, w.poolId)).status).toBe(403);
    expect((await listMessages(cee, room1.roomId)).status).toBe(404);
    expect((await send(cee, room1.roomId, "early")).status).toBe(404);
  });

  it("request guards: own pairing, junior/observer, duplicates, unknown pairing, before start", async () => {
    const { w, cee, room1, grantId } = await pendingWorld();
    expect((await requestGrant(w.bee, w.poolId, room1.pairingId)).body.error.code).toBe("OWN_PAIRING");
    expect((await requestGrant(w.j2, w.poolId, room1.pairingId)).status).toBe(403);
    expect((await requestGrant(w.obs, w.poolId, room1.pairingId)).status).toBe(403);
    const dup = await requestGrant(cee, w.poolId, room1.pairingId);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("GRANT_ALREADY_PENDING");
    expect((await requestGrant(cee, w.poolId, 99999)).status).toBe(404);
    await acceptGrant(w.bee, grantId);
    expect((await requestGrant(cee, w.poolId, room1.pairingId)).body.error.code).toBe("GRANT_ALREADY_ACTIVE");
    const outsider = { client: (await signUp("Out")).client, memberId: 0 };
    expect((await requestGrant(outsider, w.poolId, room1.pairingId)).status).toBe(404);

    await resetDb();
    const early = await makeWorld(); // ยังไม่เริ่ม
    const { pairingId } = await pairUp(early, early.bee.memberId, early.j1.memberId);
    const r = await requestGrant(early.admin, early.poolId, pairingId);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("NOT_RUNNING");
  });

  it("only the owning senior answers; accept gives exactly 24 h", async () => {
    const { w, cee, grantId } = await pendingWorld();
    expect((await acceptGrant(cee, grantId)).status).toBe(403);
    expect((await declineGrant(cee, grantId)).status).toBe(403);
    for (const who of [w.admin, w.j1]) expect((await acceptGrant(who, grantId)).status).toBe(404);
    expect((await acceptGrant(w.bee, 99999)).status).toBe(404);
    const r = await acceptGrant(w.bee, grantId);
    expect(r.status).toBe(200);
    expect(r.body.grant.status).toBe("ACTIVE");
    expect(Date.parse(r.body.grant.expiresAt) - Date.parse(r.body.grant.acceptedAt)).toBe(24 * HOUR);
    expect((await acceptGrant(w.bee, grantId)).status).toBe(409); // กดซ้ำ
  });

  it("one active impersonator per junior (409), freed again once the first one expires", async () => {
    const { w, room1, grantId } = await activeWorld();
    const dee = await addSenior(w, "Dee");
    const second = (await requestGrant(dee, w.poolId, room1.pairingId)).body.grant.id;
    const r = await acceptGrant(w.bee, second);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("IMPERSONATOR_ALREADY_ACTIVE");

    await db.impersonationGrant.update({ where: { id: grantId }, data: { expiresAt: past() } });
    expect((await acceptGrant(w.bee, second)).status).toBe(200);
    expect(await db.impersonationGrant.findUnique({ where: { id: grantId } })).toMatchObject({
      status: "ENDED", endReason: "EXPIRED", activePairingId: null,
    });
  });

  it("two accepts at the same time: exactly one wins", async () => {
    const { w, room1, grantId } = await pendingWorld();
    const dee = await addSenior(w, "Dee");
    const second = (await requestGrant(dee, w.poolId, room1.pairingId)).body.grant.id;
    const results = await Promise.all([acceptGrant(w.bee, grantId), acceptGrant(w.bee, second)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await db.impersonationGrant.count({ where: { status: "ACTIVE" } })).toBe(1);
  });

  it("impersonator reads everything except whispers, and cannot whisper", async () => {
    const { w, cee, room1 } = await pendingWorld();
    await send(w.bee, room1.roomId, "from owner");
    await send(w.j1, room1.roomId, "junior secret", { isWhisper: true });
    await send(w.bee, room1.roomId, "owner secret", { isWhisper: true });
    const accepted = (await listGrants(cee, w.poolId)).body.grants[0];
    await acceptGrant(w.bee, accepted.id);

    const seen = await listMessages(cee, room1.roomId);
    expect(seen.status).toBe(200);
    expect(seen.body.messages.map((m: { body: string }) => m.body)).toEqual(["from owner"]);
    expect((await listMessages(cee, room1.roomId, 0)).body.messages).toHaveLength(1);
    expect(JSON.stringify(seen.body)).not.toContain("secret");
    const rooms = (await listRooms(cee, w.poolId)).body.rooms;
    expect(rooms).toMatchObject([
      { id: room1.roomId, mySeat: "IMPERSONATOR", canSend: true, canWhisper: false, lastMessage: { body: "from owner" } },
    ]);
    expect(rooms[0].grant.expiresAt).toEqual(expect.any(String));
    const header = (await getRoom(cee, room1.roomId)).body.room;
    expect(header).toMatchObject({ mySeat: "IMPERSONATOR", counterpart: { as: "MEMBER", nickname: "Jun1" } });

    const w1 = await send(cee, room1.roomId, "sneaky", { isWhisper: true });
    expect(w1.status).toBe(403);
    expect(w1.body.error.code).toBe("WHISPER_NOT_ALLOWED");
  });

  it("impersonated message: junior cannot tell it apart; owner and impersonator see the mark", async () => {
    const { w, cee, room1, grantId } = await activeWorld();
    await send(w.bee, room1.roomId, "real me");
    const fake = await send(cee, room1.roomId, "also me");
    expect(fake.status).toBe(201);
    expect(fake.body.message).toMatchObject({ side: "SENIOR", isMine: true, impersonatedBy: { nickname: "Cee" } });
    expect(await db.message.findUnique({ where: { id: fake.body.message.id } })).toMatchObject({
      senderId: cee.memberId, grantId, isWhisper: false,
    });

    const junior = (await listMessages(w.j1, room1.roomId)).body.messages;
    expect(Object.keys(junior[1]).sort()).toEqual(Object.keys(junior[0]).sort());
    expect(junior[1].sender).toEqual(junior[0].sender);
    const header = [await getRoom(w.j1, room1.roomId), await listRooms(w.j1, w.poolId)];
    const everything = JSON.stringify([junior, header.map((r) => r.body)]);
    expect(everything).not.toMatch(/Cee|impersonat|realSender|grant/i);

    const owner = (await listMessages(w.bee, room1.roomId)).body.messages;
    expect(owner[0].impersonatedBy).toBeUndefined();
    expect(owner[1]).toMatchObject({ isMine: false, impersonatedBy: { memberId: cee.memberId, nickname: "Cee" } });
    expect((await getRoom(w.bee, room1.roomId)).body.room.grant).toMatchObject({
      id: grantId, impersonator: { nickname: "Cee" },
    });
    const imp = (await listMessages(cee, room1.roomId)).body.messages;
    expect(imp[0].impersonatedBy).toBeUndefined();
    expect(imp[1].impersonatedBy).toMatchObject({ memberId: cee.memberId });
  });

  it("a later impersonator does not learn who impersonated before", async () => {
    const { w, cee, room1, grantId } = await activeWorld();
    await send(cee, room1.roomId, "cee was here");
    await endGrant(w.bee, grantId);
    const dee = await addSenior(w, "Dee");
    const second = (await requestGrant(dee, w.poolId, room1.pairingId)).body.grant.id;
    await acceptGrant(w.bee, second);
    const seen = (await listMessages(dee, room1.roomId)).body.messages;
    expect(seen).toHaveLength(1);
    expect(JSON.stringify(seen)).not.toMatch(/Cee|impersonatedBy/);
  });

  it("points: first message of a grant pays impersonator + granter once; each message pays the real sender", async () => {
    const { w, cee, room1, grantId } = await activeWorld();
    expect(await karmaOf(w.bee.memberId)).toHaveLength(0); // อนุญาตเฉยๆ ยังไม่ได้แต้ม
    await send(cee, room1.roomId, "one");
    await send(cee, room1.roomId, "two");
    const mine = await karmaOf(cee.memberId);
    expect(mine.map((e) => e.type).sort()).toEqual(["IMPERSONATOR", "MESSAGE", "MESSAGE"]);
    expect(mine.find((e) => e.type === "IMPERSONATOR")?.sourceId).toBe(grantId);
    expect(await karmaOf(w.bee.memberId)).toMatchObject([{ type: "GRANTER", sourceId: grantId }]);
    expect((await db.impersonationGrant.findUnique({ where: { id: grantId } }))?.firstUsedAt).not.toBeNull();
  });

  it("24 h boundary (fake now): usable 1 ms before expiry, gone at expiry", async () => {
    const { cee, room1, grantId } = await activeWorld();
    const grant = await db.impersonationGrant.findUniqueOrThrow({ where: { id: grantId } });
    const user = await db.poolMember.findUniqueOrThrow({ where: { id: cee.memberId } });
    const expires = grant.expiresAt!.getTime();
    const before = await getRoomAccess(db, room1.roomId, user.userId, new Date(expires - 1));
    expect(before?.kind === "PAIR" && before.seat).toBe("IMPERSONATOR");
    expect(await getRoomAccess(db, room1.roomId, user.userId, new Date(expires))).toBeNull();
  });

  it("after expiry: no reading, sending says GRANT_EXPIRED, status shows EXPIRED, old messages stay", async () => {
    const { w, cee, room1, grantId } = await activeWorld();
    await send(cee, room1.roomId, "in time");
    await db.impersonationGrant.update({ where: { id: grantId }, data: { expiresAt: past() } });
    expect((await listMessages(cee, room1.roomId)).status).toBe(404);
    expect((await getRoom(cee, room1.roomId)).status).toBe(404);
    const late = await send(cee, room1.roomId, "too late");
    expect(late.status).toBe(403);
    expect(late.body.error.code).toBe("GRANT_EXPIRED");
    expect((await listRooms(cee, w.poolId)).body.rooms).toEqual([]);
    expect((await listGrants(cee, w.poolId)).body.grants[0]).toMatchObject({
      status: "EXPIRED", endReason: "EXPIRED", roomId: null,
    });
    expect((await getRoom(w.bee, room1.roomId)).body.room.grant).toBeUndefined();
    expect((await listMessages(w.j1, room1.roomId)).body.messages).toHaveLength(1);
    expect((await endGrant(w.bee, grantId)).status).toBe(409);
  });

  it("owner revokes (REVOKED) or impersonator stops (STOPPED): effective at once", async () => {
    const { w, cee, room1, grantId } = await activeWorld();
    for (const who of [w.j1, w.admin]) expect((await endGrant(who, grantId)).status).toBe(404);
    const r = await endGrant(w.bee, grantId);
    expect(r.body.grant).toMatchObject({ status: "ENDED", endReason: "REVOKED" });
    expect((await send(cee, room1.roomId, "after revoke")).body.error.code).toBe("GRANT_EXPIRED");
    expect((await endGrant(cee, grantId)).status).toBe(409);

    const again = (await requestGrant(cee, w.poolId, room1.pairingId)).body.grant.id; // ขอใหม่ได้
    await acceptGrant(w.bee, again);
    expect((await endGrant(cee, again)).body.grant).toMatchObject({ status: "ENDED", endReason: "STOPPED" });
  });

  it("decline, cancel a pending request, and requests older than 48 h", async () => {
    const { w, cee, room1, grantId } = await pendingWorld();
    expect((await declineGrant(w.bee, grantId)).body.grant.status).toBe("DECLINED");
    expect((await acceptGrant(w.bee, grantId)).status).toBe(409);

    const second = (await requestGrant(cee, w.poolId, room1.pairingId)).body.grant.id;
    expect((await endGrant(cee, second)).body.grant).toMatchObject({ status: "ENDED", endReason: "STOPPED" });

    const third = (await requestGrant(cee, w.poolId, room1.pairingId)).body.grant.id;
    await db.impersonationGrant.update({
      where: { id: third },
      data: { requestedAt: new Date(Date.now() - 48 * HOUR) },
    });
    expect((await listGrants(cee, w.poolId)).body.grants[0]).toMatchObject({ id: third, status: "EXPIRED" });
    expect((await acceptGrant(w.bee, third)).body.error.code).toBe("GRANT_NOT_PENDING");
    expect((await requestGrant(cee, w.poolId, room1.pairingId)).status).toBe(201); // ขอใหม่ได้
  });

  it("reveal ends every grant, and only then the junior learns who wrote what", async () => {
    const { w, cee, room1 } = await activeWorld();
    await send(cee, room1.roomId, "it was me");
    await revealPool(w.poolId);
    expect((await listMessages(cee, room1.roomId)).status).toBe(404);
    expect((await send(cee, room1.roomId, "still?")).body.error.code).toBe("GRANT_EXPIRED");
    expect((await listGrants(w.bee, w.poolId)).body.grants[0]).toMatchObject({
      status: "ENDED_BY_REVEAL", endReason: "REVEAL",
    });
    expect((await requestGrant(cee, w.poolId, room1.pairingId)).status).toBe(409);
    const msgs = (await listMessages(w.j1, room1.roomId)).body.messages;
    expect(msgs[0]).toMatchObject({
      impersonatedBy: { memberId: cee.memberId },
      realSender: { memberId: cee.memberId, nickname: "Cee" },
    });
  });

  it("moving the junior to another senior ends the grant (PAIR_CHANGED)", async () => {
    const { w, cee, room1 } = await activeWorld();
    await pairUp(w, w.admin.memberId, w.j1.memberId);
    expect((await listMessages(cee, room1.roomId)).status).toBe(404);
    expect((await listGrants(cee, w.poolId)).body.grants[0]).toMatchObject({
      status: "ENDED", endReason: "PAIR_CHANGED",
    });
    expect((await requestGrant(cee, w.poolId, room1.pairingId)).status).toBe(404);
  });
});
