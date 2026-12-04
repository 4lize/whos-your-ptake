import { db } from "@/lib/db";
import { revealSchema } from "@/lib/contracts/reveal";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireAdmin, requireMember, requireUser } from "@/lib/auth/require";
import { getResult, revealNow } from "@/lib/services/reveal";

// GET /api/pools/:poolId/reveal — ผลเฉลย (สมาชิกทุกคน หลังเฉลยเท่านั้น)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { pool } = await requireMember(user.id, poolId);
  return json(await getResult(db, pool, new Date()));
});

// POST /api/pools/:poolId/reveal { confirmName } — ผู้ดูแลกดเฉลยก่อนเวลา (ย้อนกลับไม่ได้)
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { pool } = await requireAdmin(user.id, poolId);
  const input = revealSchema.parse(await readJson(req));
  return json(await revealNow(db, pool, input.confirmName, new Date()));
});
