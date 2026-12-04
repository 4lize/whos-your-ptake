import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { declineGrant, requireGrant } from "@/lib/services/impersonation";

// POST /api/grants/:grantId/decline — พี่เจ้าของคู่ไม่อนุญาต
export const POST = handle<{ grantId: string }>(async (req, { params }) => {
  const grantId = parseId((await params).grantId, "grant");
  const user = await requireUser(req);
  const ctx = await requireGrant(db, grantId, user.id);
  return json({ grant: await declineGrant(db, ctx, new Date()) });
});
