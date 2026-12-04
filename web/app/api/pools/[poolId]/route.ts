import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { getJoinCodes } from "@/lib/services/pools";
import { needsAvatar, toMyMemberView, toPoolView } from "@/lib/views/pool-view";

// GET /api/pools/:poolId — ข้อมูลบ้าน + phase + บทบาทฉัน (+ รหัสเข้าบ้านเฉพาะผู้ดูแล)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const now = new Date();
  return json({
    pool: toPoolView(pool, now),
    member: toMyMemberView(member),
    needsAvatar: needsAvatar(member),
    ...(member.isAdmin ? { codes: await getJoinCodes(db, poolId) } : {}),
  });
});
