import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireAdmin, requireUser } from "@/lib/auth/require";
import { randomize } from "@/lib/services/pairing";

// POST /api/pools/:poolId/pairings/random — สุ่มเฉพาะน้องที่ยังไม่มีคู่ คู่เดิมอยู่ต่อ (ผู้ดูแล, ก่อนเริ่มเท่านั้น)
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireAdmin(user.id, poolId);
  return json(await randomize(db, pool, member, new Date()));
});
