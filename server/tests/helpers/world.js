// สร้าง "โลกจำลอง" 1 บ้านผ่าน API จริง: ผู้ดูแล(พี่) + พี่ + น้อง
import { createPoolResponseSchema, joinPoolResponseSchema } from "../../../web/lib/contracts/pools";
import { errorBodySchema } from "../../../web/lib/contracts/common";
import { expect, vi } from "vitest";
import { pool, signUp, sql } from "./api.js";

// พี่ที่ไม่มีอวตารปกติถูกเติมให้ตอนเปิดบ้าน (guards.requireMember) · เทสด่านตอนเติมไม่สำเร็จ ให้ทำให้การเติมล้มก่อน
// คืนฟังก์ชันคืนค่าเดิม
export function breakAvatarFill() {
  const original = pool.query.bind(pool);
  const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
  const spy = vi.spyOn(pool, "query").mockImplementation((query, ...rest) =>
    typeof query === "string" && /^\s*UPDATE pool_members SET avatar_name = \?, avatar_key = \?, avatar_url = \?/.test(query)
      ? Promise.reject(new Error("เติมอวตารไม่ได้ (เทสจำลอง)"))
      : original(query, ...rest),
  );
  return () => {
    spy.mockRestore();
    quiet.mockRestore();
  };
}

const HOUR = 3_600_000;
export const inHours = (h) => new Date(Date.now() + h * HOUR).toISOString();

export function expectError(res, status, code) {
  expect([res.status, res.body?.error?.code]).toEqual([status, code]);
  errorBodySchema.parse(res.body);
}

// เลื่อนเวลาบ้านด้วย SQL ตรงๆ (เทสไม่ต้องรอจริง)
export const setTimes = (poolId, startHours, endHours) =>
  sql("UPDATE pools SET start_at = ?, end_at = ? WHERE id = ?", [
    new Date(Date.now() + startHours * HOUR),
    new Date(Date.now() + endHours * HOUR),
    poolId,
  ]);
export const startPool = (poolId) => setTimes(poolId, -1, 48);

let avatarCounter = 0;
export async function join(poolId, code, client, extra = {}) {
  const res = await client.post("/api/pools/join", { code, ...extra });
  if (res.status !== 201) throw new Error(`join ไม่สำเร็จ: ${res.status} ${JSON.stringify(res.body)}`);
  client.member = joinPoolResponseSchema.parse(res.body).member;
  return client;
}
export async function joinSenior(world, client) {
  const user = client ?? (await signUp());
  avatarCounter += 1;
  return join(world.id, world.codes.senior, user, { avatarName: `อวตาร${avatarCounter}`, avatarKey: "fox" });
}
export async function joinJunior(world, client) {
  return join(world.id, world.codes.junior, client ?? (await signUp()));
}

// เจ้าของบ้าน (พี่+ผู้ดูแล) + พี่ n คน + น้อง m คน · บ้านยังไม่เริ่ม
export async function makeWorld({ seniors = 1, juniors = 1 } = {}) {
  const admin = await signUp();
  const res = await admin.post("/api/pools", { name: "บ้านทดสอบ", startAt: inHours(24), endAt: inHours(240) });
  const created = createPoolResponseSchema.parse(res.body);
  admin.member = created.member;
  const world = { id: created.pool.id, codes: created.codes, admin, seniors: [], juniors: [] };
  for (let i = 0; i < seniors; i++) world.seniors.push(await joinSenior(world));
  for (let i = 0; i < juniors; i++) world.juniors.push(await joinJunior(world));
  return world;
}

export async function pair(world, senior, junior) {
  const res = await world.admin.post(`/api/pools/${world.id}/pairings`, {
    seniorId: senior.member.id,
    juniorId: junior.member.id,
  });
  if (res.status !== 201) throw new Error(`pair ไม่สำเร็จ: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.pairing;
}

// หลังเริ่มกิจกรรม คนไม่มีคู่เหลือสิทธิ์ผู้สังเกตการณ์ → เทสที่ต้องให้คนเหล่านี้ใช้สิทธิ์ตามบทบาทได้ เรียกตัวนี้ให้เขามีคู่
// พี่ = ได้น้องใหม่ 1 คน · น้อง = ไปอยู่กับผู้ดูแล
export async function pairUpIdle(world, ...clients) {
  for (const client of clients) {
    if (client.member.role === "JUNIOR") await pair(world, world.admin, client);
    else await pair(world, client, await joinJunior(world));
  }
}
