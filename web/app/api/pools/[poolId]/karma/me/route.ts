import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { getMyKarma } from "@/lib/services/karma";

// GET /api/pools/:poolId/karma/me — คะแนนของฉันในบ้านนี้ (พี่/น้อง)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member } = await requireMember(user.id, poolId);
  return json(await getMyKarma(db, member, new Date()));
});
