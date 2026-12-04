import { db } from "@/lib/db";
import { POST as register } from "@/app/api/auth/register/route";
import { POST as createPoolRoute } from "@/app/api/pools/route";
import { POST as joinRoute } from "@/app/api/pools/join/route";
import { TestClient } from "./db";

const DAY = 86400_000;

/** สมัครผู้ใช้ใหม่ (ล็อกอินค้างใน client) */
export async function signUp(nickname: string) {
  const c = new TestClient();
  const r = await c.call(register, {
    method: "POST",
    body: {
      email: `${nickname.toLowerCase()}@example.com`,
      password: "password123",
      realName: `Real ${nickname}`,
      nickname,
    },
  });
  if (r.status !== 201) throw new Error(`signUp failed: ${JSON.stringify(r.body)}`);
  return { client: c, userId: r.body.user.id as number };
}

/** สร้างบ้าน (ยังไม่เริ่ม: start = พรุ่งนี้, end = +30 วัน) โดยผู้ใช้ client นี้ */
export async function makePool(client: TestClient, overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  const r = await client.call(createPoolRoute, {
    method: "POST",
    body: {
      name: "บ้านทดสอบ",
      startAt: new Date(now + DAY).toISOString(),
      endAt: new Date(now + 30 * DAY).toISOString(),
      ...overrides,
    },
  });
  if (r.status !== 201) throw new Error(`makePool failed: ${JSON.stringify(r.body)}`);
  return {
    poolId: r.body.pool.id as number,
    codes: r.body.codes as { senior: string; junior: string },
    memberId: r.body.member.id as number,
  };
}

let avatarSeq = 0;

/**
 * เข้าบ้านด้วยรหัส · รหัสพี่ต้องมีอวตารตอนเข้า (spec แก้เพิ่ม 17:45) — ถ้าไม่ส่ง avatar มา helper ตั้ง "พี่ทดสอบ N" ให้
 * รหัสน้องไม่ส่งอวตาร (ถ้าส่งมา service เมิน) · อยากทดสอบ body ดิบ ให้เรียก joinRoute ตรงๆ
 */
export async function joinWith(
  client: TestClient,
  code: string,
  avatar?: { avatarName: string; avatarKey: string },
) {
  let body: Record<string, unknown> = { code };
  if (avatar) body = { code, ...avatar };
  else {
    const norm = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const jc = norm ? await db.joinCode.findUnique({ where: { code: norm } }) : null;
    if (jc?.role === "SENIOR") body = { code, avatarName: `พี่ทดสอบ ${++avatarSeq}`, avatarKey: "cat-1" };
  }
  return client.call(joinRoute, { method: "POST", body });
}

export { joinRoute };

/** ทำให้บ้านอยู่ช่วงกำลังเล่น (RUNNING) */
export async function startPool(poolId: number) {
  await db.pool.update({ where: { id: poolId }, data: { startAt: new Date(Date.now() - DAY) } });
}

/** เฉลยบ้านแล้ว */
export async function revealPool(poolId: number) {
  await db.pool.update({ where: { id: poolId }, data: { revealedAt: new Date() } });
}

/**
 * บ้านมาตรฐานสำหรับ test: admin(พี่+ผู้ดูแล) + พี่ B + น้อง J1 + น้อง J2 + ผู้ชม (ผู้ชมต้องเป็น OBSERVER: ตั้งตรงใน DB)
 * คืน client + memberId ของแต่ละคน
 */
export async function makeWorld() {
  const admin = await signUp("Admin");
  const pool = await makePool(admin.client);
  const b = await signUp("Bee");
  const j1 = await signUp("Jun1");
  const j2 = await signUp("Jun2");
  const obs = await signUp("Obs");
  const rb = await joinWith(b.client, pool.codes.senior);
  const r1 = await joinWith(j1.client, pool.codes.junior);
  const r2 = await joinWith(j2.client, pool.codes.junior);
  const ro = await joinWith(obs.client, pool.codes.junior);
  await db.poolMember.update({ where: { id: ro.body.member.id }, data: { role: "OBSERVER" } });
  return {
    poolId: pool.poolId,
    codes: pool.codes,
    admin: { ...admin, memberId: pool.memberId },
    bee: { ...b, memberId: rb.body.member.id as number },
    j1: { ...j1, memberId: r1.body.member.id as number },
    j2: { ...j2, memberId: r2.body.member.id as number },
    obs: { ...obs, memberId: ro.body.member.id as number },
  };
}
