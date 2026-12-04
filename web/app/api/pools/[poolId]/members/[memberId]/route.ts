import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { getMemberProfile } from "@/lib/services/members";

// GET /api/pools/:poolId/members/:memberId — โปรไฟล์ + คะแนน (น้องดูคะแนนพี่ก่อนเฉลยไม่ได้)
export const GET = handle<{ poolId: string; memberId: string }>(async (req, { params }) => {
  const p = await params;
  const poolId = parseId(p.poolId);
  const memberId = parseId(p.memberId, "member");
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await getMemberProfile(db, pool, member, memberId, new Date()));
});
