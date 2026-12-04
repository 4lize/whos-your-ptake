import type { Db } from "@/lib/db";
import { canEarn, KARMA_RULES, type KarmaTypeName } from "@/lib/rules/karma";
import { bangkokDayKey, poolPhase } from "@/lib/rules/time";

export type AwardReason = "PAIR_LIMIT" | "WHISPER" | "PHASE" | "ROLE" | "CAP" | "DUPLICATE" | "NOT_MEMBER";
export type AwardResult = { awarded: boolean; points: number; reason?: AwardReason };

export type AwardInput = {
  poolId: number;
  memberId: number;
  type: KarmaTypeName;
  /** id ของสิ่งที่ทำให้ได้แต้ม: message / post / mission / grant (คู่กับ memberId+type ต้องไม่ซ้ำ) */
  sourceId: number;
  now: Date;
  /** ข้อความกระซิบไม่ได้แต้ม — ผู้เรียกส่งธงมาได้ (หรือไม่เรียก award เลยก็ได้) */
  isWhisper?: boolean;
};

const no = (reason: AwardReason): AwardResult => ({ awarded: false, points: 0, reason });

/**
 * ให้แต้มวิบากกรรม 1 เหตุการณ์ — เรียกจากใน transaction ของเหตุการณ์นั้น (ส่งข้อความ, โพสต์, ยืนยันภารกิจ, ...)
 * ลำดับ: กระซิบ → บทบาท/ช่วงเวลา/เพดานวัน (rules/karma) → บันทึก
 * กันซ้ำด้วย @@unique([memberId, type, sourceId]) แต่ใช้ createMany + skipDuplicates (INSERT ... ON CONFLICT DO NOTHING)
 * เพราะถ้า insert ชน unique แล้ว Prisma โยน P2002 ใน transaction เดียวกัน Postgres จะยกเลิกทั้ง transaction
 * (คำสั่งถัดไปพังหมด) — ท่านี้ทำให้ "ซ้ำ" เป็นแค่ผลลัพธ์ ไม่ใช่ error
 */
export async function award(tx: Db, input: AwardInput): Promise<AwardResult> {
  if (input.isWhisper) return no("WHISPER");

  const member = await tx.poolMember.findFirst({
    where: { id: input.memberId, poolId: input.poolId, status: "ACTIVE" },
    select: { role: true, pool: { select: { startAt: true, endAt: true, revealedAt: true } } },
  });
  if (!member) return no("NOT_MEMBER");

  const dayKey = bangkokDayKey(input.now);
  const countedToday = await tx.karmaEvent.count({
    where: { memberId: input.memberId, type: input.type, dayKey },
  });
  const verdict = canEarn({
    type: input.type,
    countedToday,
    phase: poolPhase(member.pool, input.now),
    role: member.role,
  });
  if (!verdict.ok) return no(verdict.reason);

  const created = await tx.karmaEvent.createMany({
    data: [
      {
        poolId: input.poolId,
        memberId: input.memberId,
        type: input.type,
        points: KARMA_RULES[input.type].points,
        sourceId: input.sourceId,
        dayKey,
      },
    ],
    skipDuplicates: true,
  });
  return created.count === 1 ? { awarded: true, points: verdict.points } : no("DUPLICATE");
}

/** คะแนนรวม = ผลรวม points ของทุก event ของสมาชิกคนนั้น (spec 7) */
export async function getScore(client: Db, memberId: number): Promise<number> {
  const agg = await client.karmaEvent.aggregate({ where: { memberId }, _sum: { points: true } });
  return agg._sum.points ?? 0;
}
