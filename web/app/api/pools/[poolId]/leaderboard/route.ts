import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { getLeaderboard } from "@/lib/services/karma";

// GET /api/pools/:poolId/leaderboard — 10 อันดับพี่ + อันดับของฉัน (น้องก่อนเฉลย 403)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await getLeaderboard(db, pool, member, new Date()));
});
