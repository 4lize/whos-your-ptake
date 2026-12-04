import { db } from "@/lib/db";
import { regenerateCodeSchema } from "@/lib/contracts/pools";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireAdmin, requireUser } from "@/lib/auth/require";
import { regenerateJoinCode } from "@/lib/services/pools";

// POST /api/pools/:poolId/codes/regenerate — ผู้ดูแลออกรหัสเข้าบ้านใหม่ { role } → { codes }
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  await requireAdmin(user.id, poolId);
  const { role } = regenerateCodeSchema.parse(await readJson(req));
  return json({ codes: await regenerateJoinCode(db, poolId, role) });
});
