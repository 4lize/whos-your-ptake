import { db } from "@/lib/db";
import { listMissionsQuerySchema } from "@/lib/contracts/missions";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listMissions } from "@/lib/services/missions";

// GET /api/pools/:poolId/missions?view=open|asked|taken — ตลาดภารกิจ (ไม่ใช่พี่ = 404)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const query = listMissionsQuerySchema.parse({ view: new URL(req.url).searchParams.get("view") ?? undefined });
  return json({ missions: await listMissions(db, pool, member, query) });
});
