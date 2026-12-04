import { randomInt } from "node:crypto";
import type { Db } from "@/lib/db";
import { db } from "@/lib/db";
import type { CreatePoolInput, JoinCodes } from "@/lib/contracts/pools";
import { badRequest, conflict, isPrismaError, notFound } from "@/lib/http";
import { poolPhase } from "@/lib/rules/time";
import { toMyMemberView, toPoolView, needsAvatar } from "@/lib/views/pool-view";

// รหัสเข้าบ้าน: 8 ตัว จากตัวอักษรที่ไม่สับสน (ไม่มี 0/O, 1/I/L)
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateJoinCode(length = 8): string {
  let out = "";
  for (let i = 0; i < length; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

/** ผู้ใช้พิมพ์ตัวเล็ก/มีขีด/เว้นวรรคได้ — เทียบแบบตัวใหญ่ล้วน */
export function normalizeJoinCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * สร้างบ้าน: บ้าน + รหัส 2 ชุด + คนสร้างเป็นสมาชิก SENIOR + ผู้ดูแล (spec amendment 2026-12-04)
 * ทั้งหมดใน transaction เดียว; รหัสชนกัน (P2002 บน JoinCode.code) → ลองใหม่
 */
export async function createPool(client: typeof db, userId: number, input: CreatePoolInput, now: Date) {
  const startAt = new Date(input.startAt);
  const endAt = new Date(input.endAt);
  if (endAt <= now) throw badRequest("เวลาสิ้นสุดต้องอยู่ในอนาคต", "END_IN_PAST");

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      return await client.$transaction(async (tx) => {
        const pool = await tx.pool.create({
          data: {
            name: input.name,
            description: input.description ?? "",
            startAt,
            endAt,
            createdById: userId,
          },
        });
        const codes: JoinCodes = { senior: generateJoinCode(), junior: generateJoinCode() };
        await tx.joinCode.createMany({
          data: [
            { poolId: pool.id, role: "SENIOR", code: codes.senior },
            { poolId: pool.id, role: "JUNIOR", code: codes.junior },
          ],
        });
        const member = await tx.poolMember.create({
          data: { poolId: pool.id, userId, role: "SENIOR", isAdmin: true },
        });
        return {
          pool: toPoolView(pool, now),
          codes,
          member: toMyMemberView(member),
          needsAvatar: needsAvatar(member),
        };
      });
    } catch (err) {
      if (isPrismaError(err, "P2002") && attempt < 4) continue; // รหัสซ้ำ — สุ่มใหม่
      throw err;
    }
  }
  throw new Error("unreachable");
}

export async function listMyPools(client: Db, userId: number, now: Date) {
  const rows = await client.poolMember.findMany({
    where: { userId, status: "ACTIVE" },
    include: { pool: true },
    orderBy: { id: "desc" },
  });
  return rows.map(({ pool, ...member }) => ({
    pool: toPoolView(pool, now),
    member: toMyMemberView(member),
  }));
}

export async function getJoinCodes(client: Db, poolId: number): Promise<JoinCodes> {
  const rows = await client.joinCode.findMany({ where: { poolId } });
  return {
    senior: rows.find((r) => r.role === "SENIOR")?.code ?? "",
    junior: rows.find((r) => r.role === "JUNIOR")?.code ?? "",
  };
}

/** เข้าบ้านด้วยรหัส — บทบาทมาจากรหัส (พี่/น้อง) */
export async function joinPool(client: typeof db, userId: number, rawCode: string, now: Date) {
  const code = normalizeJoinCode(rawCode);
  const jc = code
    ? await client.joinCode.findUnique({ where: { code }, include: { pool: true } })
    : null;
  if (!jc) throw notFound("รหัสเข้าบ้านไม่ถูกต้อง", "INVALID_CODE");

  if (poolPhase(jc.pool, now) === "REVEALED") {
    throw conflict("บ้านนี้เฉลยไปแล้ว เข้าร่วมไม่ได้", "POOL_REVEALED");
  }
  const existing = await client.poolMember.findUnique({
    where: { poolId_userId: { poolId: jc.poolId, userId } },
  });
  if (existing) throw conflict("คุณอยู่ในบ้านนี้แล้ว", "ALREADY_MEMBER");

  try {
    const member = await client.poolMember.create({
      data: { poolId: jc.poolId, userId, role: jc.role },
    });
    return { pool: toPoolView(jc.pool, now), member: toMyMemberView(member), needsAvatar: needsAvatar(member) };
  } catch (err) {
    // กดเข้าพร้อมกันสองครั้ง: unique (poolId, userId) กันไว้
    if (isPrismaError(err, "P2002")) throw conflict("คุณอยู่ในบ้านนี้แล้ว", "ALREADY_MEMBER");
    throw err;
  }
}
