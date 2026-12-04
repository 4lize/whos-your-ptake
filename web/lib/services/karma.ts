import type { Db } from "@/lib/db";
import type { KarmaMeResponse, LeaderboardResponse, ScoreView } from "@/lib/contracts/karma";
import { forbidden } from "@/lib/http";
import { canSeeLeaderboard, canSeeScore } from "@/lib/policies/visibility";
import { canEarn, KARMA_RULES, KARMA_TYPES, rankByScore, type KarmaTypeName } from "@/lib/rules/karma";
import { bangkokDayKey, isRevealed, poolPhase, type PoolTimes } from "@/lib/rules/time";
import { personSelect, toPersonRef } from "@/lib/views/post-view";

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

/**
 * คะแนนของคนอื่น (หรือของตัวเอง) ตามสิทธิ์ผู้ดู — น้องดูคะแนนพี่ก่อนเฉลยได้ { score: null, hidden: true }
 * ตัดสินก่อน query: คนที่ไม่มีสิทธิ์ ตัวเลขไม่ถูกดึงออกจากฐานข้อมูลเลย
 * ผู้เรียกต้องตรวจเองแล้วว่าทั้งสองคนอยู่บ้านเดียวกัน
 */
export async function getMemberScore(
  client: Db,
  viewer: { id: number; role: string },
  target: { id: number; role: string },
  revealed: boolean,
): Promise<ScoreView> {
  if (!canSeeScore(viewer, target, revealed)) return { score: null, hidden: true };
  return { score: await getScore(client, target.id), hidden: false };
}

/** หน้า "คะแนนของฉัน": คะแนนรวม + วันนี้ใช้เพดานไปเท่าไร + 20 รายการล่าสุด (พี่/น้องเท่านั้น) */
export async function getMyKarma(
  client: Db,
  member: { id: number; role: string },
  now: Date,
): Promise<KarmaMeResponse> {
  if (member.role === "OBSERVER") throw forbidden("ผู้ชมไม่มีคะแนน", "NO_KARMA_FOR_OBSERVER");

  const [total, counts, recent] = await Promise.all([
    getScore(client, member.id),
    client.karmaEvent.groupBy({
      by: ["type"],
      where: { memberId: member.id, dayKey: bangkokDayKey(now) },
      _count: { _all: true },
    }),
    client.karmaEvent.findMany({
      where: { memberId: member.id },
      select: { id: true, type: true, points: true, createdAt: true },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }], // ตามเวลาที่เกิด (seed บันทึกย้อนหลัง id จึงไม่เรียงตามเวลา)
      take: 20,
    }),
  ]);

  const usedToday = new Map(counts.map((c) => [c.type, c._count._all]));
  const today: KarmaMeResponse["today"] = {};
  for (const type of KARMA_TYPES) {
    // ถามกฎเดียวกับตอนให้แต้มว่าบทบาทนี้ได้ชนิดนี้ไหม (กันตารางสองที่ไม่ตรงกัน)
    const rule = canEarn({ type, countedToday: 0, phase: "RUNNING", role: member.role as "SENIOR" | "JUNIOR" });
    if (rule.ok) today[type] = { used: usedToday.get(type) ?? 0, cap: KARMA_RULES[type].dailyCap, points: rule.points };
  }

  return { total, today, recent: recent.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) };
}

const LEADERBOARD_SIZE = 10;

/** กระดานอันดับพี่: ตัดสินสิทธิ์ก่อน query · พี่ที่ยังไม่มีแต้มติดตารางด้วย (0) · อันดับของฉันคิดจากพี่ทุกคน ไม่ใช่แค่ 10 แถว */
export async function getLeaderboard(
  client: Db,
  pool: PoolTimes & { id: number },
  viewer: { id: number; role: string },
  now: Date,
): Promise<LeaderboardResponse> {
  if (!canSeeLeaderboard(viewer, isRevealed(pool, now))) {
    throw forbidden("น้องเทคดูกระดานอันดับได้หลังวันเฉลย", "LEADERBOARD_HIDDEN");
  }

  const [seniors, sums] = await Promise.all([
    client.poolMember.findMany({
      where: { poolId: pool.id, role: "SENIOR", status: "ACTIVE" },
      select: personSelect,
    }),
    // GROUP BY ในฐานข้อมูลครั้งเดียว ไม่ query ทีละคน
    client.karmaEvent.groupBy({ by: ["memberId"], where: { poolId: pool.id }, _sum: { points: true } }),
  ]);
  const totals = new Map(sums.map((s) => [s.memberId, s._sum.points ?? 0]));
  const ranked = rankByScore(seniors.map((s) => ({ id: s.id, score: totals.get(s.id) ?? 0, person: s })));
  const mine = ranked.find((r) => r.id === viewer.id);

  return {
    top: ranked.slice(0, LEADERBOARD_SIZE).map((r) => ({
      rank: r.rank,
      score: r.score,
      member: { ...toPersonRef(r.person), isMe: r.id === viewer.id },
    })),
    me: mine ? { rank: mine.rank, score: mine.score } : null,
  };
}
