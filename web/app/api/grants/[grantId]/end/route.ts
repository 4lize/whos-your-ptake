import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { endGrant, requireGrant } from "@/lib/services/impersonation";

// POST /api/grants/:grantId/end — พี่เจ้าของยกเลิก หรือคนสวมรอยหยุดเอง
export const POST = handle<{ grantId: string }>(async (req, { params }) => {
  const grantId = parseId((await params).grantId, "grant");
  const user = await requireUser(req);
  const ctx = await requireGrant(db, grantId, user.id);
  return json({ grant: await endGrant(db, ctx, new Date()) });
});
