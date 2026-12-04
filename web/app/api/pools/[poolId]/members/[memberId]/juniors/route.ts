import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listJuniorsOf } from "@/lib/services/members";

// GET /api/pools/:poolId/members/:memberId/juniors — น้องของพี่คนนั้น (พี่/ผู้ดูแล; ทุกคนหลังเฉลย)
export const GET = handle<{ poolId: string; memberId: string }>(async (req, { params }) => {
  const p = await params;
  const poolId = parseId(p.poolId);
  const seniorMemberId = parseId(p.memberId, "member");
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json({ juniors: await listJuniorsOf(db, pool, member, seniorMemberId, new Date()) });
});
