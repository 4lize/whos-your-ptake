import { db } from "@/lib/db";
import { listMembersQuerySchema } from "@/lib/contracts/pools";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listMembers } from "@/lib/services/members";

// GET /api/pools/:poolId/members?role=SENIOR — รายชื่อสมาชิก (view ตามผู้ดู)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const query = listMembersQuerySchema.parse({
    role: new URL(req.url).searchParams.get("role") ?? undefined,
  });
  return json({ members: await listMembers(db, pool, member, new Date(), query.role) });
});
