import type { Db } from "@/lib/db";
import type { GetGuessResponse, GuessView, PutGuessResponse } from "@/lib/contracts/guess";
import { badRequest, conflict, forbidden, notFound } from "@/lib/http";
import { isRevealed, type PoolTimes } from "@/lib/rules/time";
import { personSelect, toPersonRef, type PersonRow } from "@/lib/views/post-view";

type Pool = PoolTimes & { id: number };
type Member = { id: number; role: string };

const guessSelect = { guessedSeniorId: true, updatedAt: true, guessedSenior: { select: personSelect } } as const;
type GuessRow = { guessedSeniorId: number; updatedAt: Date; guessedSenior: PersonRow };

function toGuessView(row: GuessRow): GuessView {
  return {
    seniorId: row.guessedSeniorId,
    senior: toPersonRef(row.guessedSenior), // โปรไฟล์จริงเท่านั้น ไม่มีอวตาร
    updatedAt: row.updatedAt.toISOString(),
  };
}

function assertJunior(member: Member) {
  if (member.role !== "JUNIOR") throw forbidden("เฉพาะน้องเทคเท่านั้นที่ทายพี่เทคได้", "JUNIOR_ONLY");
}

/** ทาย/เปลี่ยนคำทาย — ก่อนวันเฉลย เป้าหมายต้องเป็นพี่ในบ้านเดียวกัน · น้อง 1 คนมีคำตอบเดียว (upsert) */
export async function upsertGuess(
  client: Db,
  pool: Pool,
  member: Member,
  seniorId: number,
  now: Date,
): Promise<PutGuessResponse> {
  assertJunior(member);
  if (isRevealed(pool, now)) throw conflict("เฉลยแล้ว เปลี่ยนคำทายไม่ได้", "POOL_REVEALED");
  const target = await client.poolMember.findFirst({
    where: { id: seniorId, poolId: pool.id, status: "ACTIVE" },
    select: { role: true },
  });
  if (!target) throw notFound("ไม่พบสมาชิกคนนี้ในบ้าน", "MEMBER_NOT_FOUND");
  if (target.role !== "SENIOR") throw badRequest("ต้องเลือกคนที่เป็นพี่เทค", "NOT_A_SENIOR");

  const row = await client.guess.upsert({
    where: { juniorId: member.id },
    create: { juniorId: member.id, guessedSeniorId: seniorId },
    update: { guessedSeniorId: seniorId },
    select: guessSelect,
  });
  return { guess: toGuessView(row) };
}

/** คำทายของฉัน — ถูก/ผิดคำนวณตอนอ่าน และใส่ในคำตอบเฉพาะหลังวันเฉลย */
export async function getGuess(client: Db, pool: Pool, member: Member, now: Date): Promise<GetGuessResponse> {
  assertJunior(member);
  const row = await client.guess.findUnique({ where: { juniorId: member.id }, select: guessSelect });
  const guess = row ? toGuessView(row) : null;
  if (!isRevealed(pool, now)) return { guess };

  const pairing = await client.pairing.findUnique({
    where: { activeJuniorId: member.id },
    select: { seniorId: true },
  });
  return { guess, correct: row && pairing ? row.guessedSeniorId === pairing.seniorId : null };
}
