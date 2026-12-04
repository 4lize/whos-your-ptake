import { db } from "@/lib/db";
import { handle, noContent, parseId } from "@/lib/http";
import { requireAdmin, requireUser } from "@/lib/auth/require";
import { unpair } from "@/lib/services/pairing";

// DELETE /api/pools/:poolId/pairings/:pairingId — ก่อนเริ่มลบ, หลังเริ่มจบคู่ (ผู้ดูแล)
export const DELETE = handle<{ poolId: string; pairingId: string }>(async (req, { params }) => {
  const p = await params;
  const poolId = parseId(p.poolId);
  const pairingId = parseId(p.pairingId, "pairing");
  const user = await requireUser(req);
  const { pool } = await requireAdmin(user.id, poolId);
  await unpair(db, pool, pairingId, new Date());
  return noContent();
});
