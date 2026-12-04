import { db } from "@/lib/db";
import { putGuessSchema } from "@/lib/contracts/guess";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { getGuess, upsertGuess } from "@/lib/services/guesses";

// GET /api/pools/:poolId/guess — คำทายของฉัน (+ ถูก/ผิด หลังวันเฉลย) · น้องเท่านั้น
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await getGuess(db, pool, member, new Date()));
});

// PUT /api/pools/:poolId/guess { seniorId } — ทาย/เปลี่ยนคำทาย (ก่อนวันเฉลย)
export const PUT = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const input = putGuessSchema.parse(await readJson(req));
  return json(await upsertGuess(db, pool, member, input.seniorId, new Date()));
});
