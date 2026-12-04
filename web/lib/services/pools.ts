import { randomInt } from "node:crypto";
import type { Db } from "@/lib/db";
import { db } from "@/lib/db";
import type { CreatePoolInput, JoinCodes, JoinPoolInput, UpdatePoolInput } from "@/lib/contracts/pools";
import { badRequest, conflict, isPrismaError, notFound } from "@/lib/http";
import { assertAvatarNameAllowed, avatarNameTaken } from "@/lib/services/members";
import { checkPoolDates, type PoolDatesError } from "@/lib/rules/pool";
import { poolPhase, type PoolTimes } from "@/lib/rules/time";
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

/**
 * เข้าบ้านด้วยรหัส — บทบาทมาจากรหัส (พี่/น้อง)
 * รหัสพี่ต้องมีอวตาร (ชื่อ + รูป) ตั้งพร้อมสร้างแถวสมาชิก: ไม่ผ่านกฎชื่อ = ไม่เป็นสมาชิก (ลองใหม่ได้)
 * รหัสน้อง: เมินช่องอวตาร น้องไม่มีอวตาร
 */
export async function joinPool(client: typeof db, userId: number, input: JoinPoolInput, now: Date) {
  const code = normalizeJoinCode(input.code);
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
  if (existing?.status === "ACTIVE") throw conflict("คุณอยู่ในบ้านนี้แล้ว", "ALREADY_MEMBER");

  let avatar: { avatarName: string; avatarKey: string } | null = null;
  if (jc.role === "SENIOR") {
    if (!input.avatarName || !input.avatarKey) {
      throw badRequest("พี่เทคต้องตั้งชื่อและรูปอวตารตอนเข้าบ้าน", "AVATAR_REQUIRED");
    }
    avatar = { avatarName: input.avatarName, avatarKey: input.avatarKey };
    const me = await client.user.findUniqueOrThrow({
      where: { id: userId },
      select: { realName: true, nickname: true },
    });
    await assertAvatarNameAllowed(client, jc.poolId, avatar.avatarName, me);
  }

  try {
    // เคยออกจากบ้านนี้ (LEFT): กลับมาใช้แถวเดิม (ประวัติ/คะแนนยังอยู่) ในบทบาทตามรหัสที่ใช้ · ไม่เป็นผู้ดูแลอีก
    const member = existing
      ? await client.poolMember.update({
          where: { id: existing.id },
          data: { status: "ACTIVE", role: jc.role, isAdmin: false, avatarName: null, avatarKey: null, ...avatar },
        })
      : await client.poolMember.create({ data: { poolId: jc.poolId, userId, role: jc.role, ...avatar } });
    return { pool: toPoolView(jc.pool, now), member: toMyMemberView(member), needsAvatar: needsAvatar(member) };
  } catch (err) {
    if (isPrismaError(err, "P2002")) {
      // unique ได้สองแบบ: (poolId, userId) = กดเข้าพร้อมกันสองครั้ง · (poolId, avatarName) = ชื่ออวตารชนกัน
      const nowMember = await client.poolMember.findUnique({
        where: { poolId_userId: { poolId: jc.poolId, userId } },
        select: { id: true },
      });
      throw nowMember ? conflict("คุณอยู่ในบ้านนี้แล้ว", "ALREADY_MEMBER") : avatarNameTaken();
    }
    throw err;
  }
}

const DATE_ERRORS: Record<PoolDatesError, () => Error> = {
  REVEALED: () => conflict("บ้านนี้เฉลยไปแล้ว แก้วันไม่ได้", "POOL_REVEALED"),
  STARTED: () => conflict("กิจกรรมเริ่มแล้ว แก้เวลาเริ่มไม่ได้", "POOL_STARTED"),
  END_IN_PAST: () => badRequest("เวลาสิ้นสุดต้องอยู่ในอนาคต", "END_IN_PAST"),
  BAD_RANGE: () => badRequest("เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด", "BAD_DATES"),
};

/**
 * ผู้ดูแลแก้ข้อมูลบ้าน — ชื่อ/คำอธิบายแก้ได้ตลอด วันที่ต้องผ่าน checkPoolDates
 * เงื่อนไขเดียวกันถูกใส่ใน where ของ updateMany อีกรอบ: ถ้าระหว่างนี้มีคนกดเฉลย / ถึงเวลาเริ่ม / อีกคนเลื่อนวัน
 * จะได้ 0 แถว → 409 (ไม่ใช่เขียนทับจากข้อมูลเก่า)
 */
export async function updatePool(
  client: Db,
  pool: PoolTimes & { id: number },
  input: UpdatePoolInput,
  now: Date,
) {
  const check = checkPoolDates(
    pool,
    {
      startAt: input.startAt ? new Date(input.startAt) : undefined,
      endAt: input.endAt ? new Date(input.endAt) : undefined,
    },
    now,
  );
  if (!check.ok) throw DATE_ERRORS[check.reason]();
  const { startAt, endAt } = check.changes;

  const stillAllowed = [
    ...(startAt || endAt ? [{ revealedAt: null }, { endAt: { gt: now } }] : []),
    ...(startAt ? [{ startAt: { gt: now } }] : []),
    ...(startAt && !endAt ? [{ endAt: { gt: startAt } }] : []),
    ...(endAt && !startAt ? [{ startAt: { lt: endAt } }] : []),
  ];
  const r = await client.pool.updateMany({
    where: { id: pool.id, AND: stillAllowed },
    data: { name: input.name, description: input.description, startAt, endAt },
  });
  if (r.count !== 1) throw conflict("ข้อมูลบ้านเปลี่ยนไปแล้ว ลองโหลดใหม่", "POOL_CHANGED");
  return toPoolView(await client.pool.findUniqueOrThrow({ where: { id: pool.id } }), now);
}

/**
 * ออกรหัสใหม่ให้บทบาทเดียว (รหัสเก่าใช้ไม่ได้ทันที สมาชิกที่เข้าแล้วไม่กระทบ)
 * code ห้ามซ้ำทั้งระบบ — ชน unique (P2002) ก็สุ่มใหม่ · generate เปลี่ยนได้เพื่อให้ test จำลองการชน
 */
export async function regenerateJoinCode(
  client: Db,
  poolId: number,
  role: "SENIOR" | "JUNIOR",
  generate: () => string = generateJoinCode,
): Promise<JoinCodes> {
  for (let attempt = 0; ; attempt++) {
    const code = generate();
    try {
      await client.joinCode.upsert({
        where: { poolId_role: { poolId, role } },
        update: { code },
        create: { poolId, role, code },
      });
      return getJoinCodes(client, poolId);
    } catch (err) {
      if (!isPrismaError(err, "P2002") || attempt >= 4) throw err;
    }
  }
}
