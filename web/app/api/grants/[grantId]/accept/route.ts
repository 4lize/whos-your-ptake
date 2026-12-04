import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { acceptGrant, requireGrant } from "@/lib/services/impersonation";

// POST /api/grants/:grantId/accept — พี่เจ้าของคู่อนุญาต (เริ่มนับ 24 ชม.)
export const POST = handle<{ grantId: string }>(async (req, { params }) => {
  const grantId = parseId((await params).grantId, "grant");
  const user = await requireUser(req);
  const ctx = await requireGrant(db, grantId, user.id);
  return json({ grant: await acceptGrant(db, ctx, new Date()) });
});
