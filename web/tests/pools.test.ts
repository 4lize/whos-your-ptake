import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { GET as listPools, POST as createPool } from "@/app/api/pools/route";
import { GET as getPool } from "@/app/api/pools/[poolId]/route";
import { GET as listMembers } from "@/app/api/pools/[poolId]/members/route";
import { PATCH as setAvatar } from "@/app/api/pools/[poolId]/members/me/route";
import { GET as juniorsOf } from "@/app/api/pools/[poolId]/members/[memberId]/juniors/route";
import { generateJoinCode, normalizeJoinCode } from "@/lib/services/pools";
import { TestClient, resetDb } from "./helpers/db";
import { joinWith, makePool, makeWorld, revealPool, signUp, startPool } from "./helpers/world";

const P = (poolId: number, extra: Record<string, string> = {}) => ({ params: { poolId: String(poolId), ...extra } });

describe("join codes (pure)", () => {
  it("are 8 chars, unambiguous alphabet, and normalise user input", () => {
    for (let i = 0; i < 50; i++) expect(generateJoinCode()).toMatch(/^[A-HJ-KM-NP-Z2-9]{8}$/);
    expect(normalizeJoinCode(" ab-cd 23x ")).toBe("ABCD23X");
  });
});

describe("pools", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("create → two different codes, creator is SENIOR + admin, needs an avatar", async () => {
    const { client } = await signUp("Owner");
    const r = await client.call(createPool, {
      method: "POST",
      body: { name: "บ้านหนึ่ง", startAt: new Date(Date.now() + 86400_000).toISOString(), endAt: new Date(Date.now() + 9 * 86400_000).toISOString() },
    });
    expect(r.status).toBe(201);
    expect(r.body.codes.senior).not.toBe(r.body.codes.junior);
    expect(r.body.member).toMatchObject({ role: "SENIOR", isAdmin: true, avatarName: null });
    expect(r.body.needsAvatar).toBe(true);
    expect(r.body.pool.phase).toBe("UPCOMING");
    const mine = await client.call(listPools);
    expect(mine.body.pools).toHaveLength(1);
  });

  it("validation: start must be before end, end must be in the future, login required", async () => {
    const { client } = await signUp("Owner");
    const now = Date.now();
    const iso = (ms: number) => new Date(ms).toISOString();
    const bad1 = await client.call(createPool, { method: "POST", body: { name: "x", startAt: iso(now + 5e6), endAt: iso(now + 1e6) } });
    expect(bad1.status).toBe(400);
    const bad2 = await client.call(createPool, { method: "POST", body: { name: "x", startAt: iso(now - 9e6), endAt: iso(now - 1e6) } });
    expect(bad2.status).toBe(400);
    const anon = await new TestClient().call(createPool, { method: "POST", body: {} });
    expect(anon.status).toBe(401);
  });

  it("join: each code gives its own role; sloppy input works; duplicate 409; bad code 404", async () => {
    const w = await makeWorld();
    expect((await db.poolMember.findUnique({ where: { id: w.bee.memberId } }))?.role).toBe("SENIOR");
    expect((await db.poolMember.findUnique({ where: { id: w.j1.memberId } }))?.role).toBe("JUNIOR");

    const late = await signUp("Late");
    const sloppy = ` ${w.codes.junior.slice(0, 4).toLowerCase()}-${w.codes.junior.slice(4).toLowerCase()} `;
    const ok = await joinWith(late.client, sloppy);
    expect(ok.status).toBe(201);
    expect(ok.body.member.role).toBe("JUNIOR");
    expect(ok.body.needsAvatar).toBe(false);

    expect((await joinWith(late.client, w.codes.senior)).status).toBe(409); // อยู่แล้ว (ต่างบทบาทก็ไม่ได้)
    expect((await joinWith(late.client, "ZZZZZZZZ")).status).toBe(404);
    expect((await joinWith(late.client, "   ")).status).toBe(400);
  });

  it("join is refused once the pool is revealed", async () => {
    const owner = await signUp("Owner");
    const pool = await makePool(owner.client);
    await revealPool(pool.poolId);
    const other = await signUp("Other");
    const r = await joinWith(other.client, pool.codes.junior);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("POOL_REVEALED");
  });

  it("GET pool: members see it, only the admin sees codes, outsiders get 404", async () => {
    const w = await makeWorld();
    const admin = await w.admin.client.call(getPool, P(w.poolId));
    expect(admin.status).toBe(200);
    expect(admin.body.codes).toEqual(w.codes);
    const junior = await w.j1.client.call(getPool, P(w.poolId));
    expect(junior.status).toBe(200);
    expect(junior.body.codes).toBeUndefined();
    expect(JSON.stringify(junior.body)).not.toContain(w.codes.senior);

    const outsider = await signUp("Outsider");
    expect((await outsider.client.call(getPool, P(w.poolId))).status).toBe(404);
    expect((await outsider.client.call(getPool, { params: { poolId: "abc" } })).status).toBe(404);
  });
});

describe("avatars + member views", () => {
  beforeEach(resetDb);
  afterAll(async () => {
    await resetDb();
    await db.$disconnect();
  });

  it("senior sets an avatar; junior/observer can't; names unique and must not reveal real names", async () => {
    const w = await makeWorld();
    const ok = await w.bee.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "แมวส้ม", avatarKey: "cat-1" } });
    expect(ok.status).toBe(200);
    expect(ok.body.member.avatarName).toBe("แมวส้ม");

    const dup = await w.admin.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "แมวส้ม", avatarKey: "cat-2" } });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe("AVATAR_NAME_TAKEN");

    const reveals = await w.admin.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "jun1", avatarKey: "cat-2" } });
    expect(reveals.status).toBe(409); // ตรงชื่อเล่นของน้อง (ไม่สนตัวพิมพ์)
    expect(reveals.body.error.code).toBe("AVATAR_NAME_REVEALS");

    const junior = await w.j1.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "หมา", avatarKey: "dog-1" } });
    expect(junior.status).toBe(403);
    const badKey = await w.admin.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "หมี", avatarKey: "Has Space" } });
    expect(badKey.status).toBe(400);
  });

  it("avatar can be changed after the start and after reveal (no lock)", async () => {
    const w = await makeWorld();
    for (const [name, when] of [["แมว", startPool], ["เสือ", revealPool]] as const) {
      await when(w.poolId);
      const r = await w.bee.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: name, avatarKey: "cat-1" } });
      expect([r.status, r.body.member?.avatarName]).toEqual([200, name]);
    }
  });

  it("only SENIOR rows ever show an avatar (leftover values on other roles stay hidden)", async () => {
    const w = await makeWorld();
    await db.poolMember.update({ where: { id: w.obs.memberId }, data: { avatarName: "ของเก่า", avatarKey: "cat-1" } });
    for (const who of [w.obs, w.bee]) {
      const r = await who.client.call(listMembers, P(w.poolId));
      const obs = r.body.members.find((m: { id: number }) => m.id === w.obs.memberId);
      expect(obs).toMatchObject({ avatarName: null, avatarKey: null });
    }
    const mine = await w.obs.client.call(getPool, P(w.poolId));
    expect(mine.body.member).toMatchObject({ avatarName: null, avatarKey: null });
  });

  it("junior and observer see NO senior avatars before reveal; seniors do; everyone after reveal", async () => {
    const w = await makeWorld();
    await w.bee.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "แมวส้ม", avatarKey: "cat-1" } });
    await w.admin.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "หมีขาว", avatarKey: "bear-1" } });

    const avatarsSeenBy = async (who: { client: TestClient }) => {
      const r = await who.client.call(listMembers, P(w.poolId));
      expect(r.status).toBe(200);
      return r.body.members.filter((m: { avatarName: string | null }) => m.avatarName !== null).length;
    };
    expect(await avatarsSeenBy(w.j1)).toBe(0);
    expect(await avatarsSeenBy(w.obs)).toBe(0);
    expect(await avatarsSeenBy(w.bee)).toBe(2);
    expect(await avatarsSeenBy(w.admin)).toBe(2);

    // ข้อมูลดิบที่น้องได้รับต้องไม่มีชื่ออวตารที่ไหนเลย (ไม่ใช่แค่ฟิลด์ว่าง)
    const raw = JSON.stringify((await w.j1.client.call(listMembers, P(w.poolId))).body);
    expect(raw).not.toContain("แมวส้ม");
    expect(raw).not.toContain("bear-1");
    expect(raw).not.toMatch(/passwordHash|email/);

    await revealPool(w.poolId);
    expect(await avatarsSeenBy(w.j1)).toBe(2);
    expect(await avatarsSeenBy(w.obs)).toBe(2);
  });

  it("an observer-admin (creator who moved to OBSERVER) does not see avatars before reveal", async () => {
    const w = await makeWorld();
    await w.bee.client.call(setAvatar, { ...P(w.poolId), method: "PATCH", body: { avatarName: "แมวส้ม", avatarKey: "cat-1" } });
    await db.poolMember.update({ where: { id: w.admin.memberId }, data: { role: "OBSERVER" } });
    const r = await w.admin.client.call(listMembers, P(w.poolId));
    expect(r.body.members.every((m: { avatarName: string | null }) => m.avatarName === null)).toBe(true);
  });

  it("role filter works and bad filter is 400", async () => {
    const w = await makeWorld();
    const r = await w.j1.client.call(listMembers, { ...P(w.poolId), path: "/pools/1/members?role=JUNIOR" });
    expect(r.status).toBe(200);
    const bad = await w.j1.client.call(listMembers, { ...P(w.poolId), path: "/pools/1/members?role=BOSS" });
    expect(bad.status).toBe(400);
  });

  it("juniors-of: seniors/admin may look, juniors may not (until reveal); target must be a senior", async () => {
    const w = await makeWorld();
    await db.pairing.create({
      data: { poolId: w.poolId, seniorId: w.bee.memberId, juniorId: w.j1.memberId, activeJuniorId: w.j1.memberId },
    });
    const call = (who: { client: TestClient }, memberId: number) =>
      who.client.call(juniorsOf, P(w.poolId, { memberId: String(memberId) }));

    const asSenior = await call(w.admin, w.bee.memberId);
    expect(asSenior.status).toBe(200);
    expect(asSenior.body.juniors).toHaveLength(1);
    expect(asSenior.body.juniors[0].junior.nickname).toBe("Jun1");

    expect((await call(w.j2, w.bee.memberId)).status).toBe(403);
    expect((await call(w.obs, w.bee.memberId)).status).toBe(403);
    expect((await call(w.admin, w.j1.memberId)).status).toBe(404); // เป้าหมายไม่ใช่พี่
    expect((await call(w.admin, 99999)).status).toBe(404);

    await revealPool(w.poolId);
    expect((await call(w.j2, w.bee.memberId)).status).toBe(200);
  });
});
