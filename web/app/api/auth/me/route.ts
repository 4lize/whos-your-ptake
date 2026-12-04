import { db } from "@/lib/db";
import { updateMeSchema } from "@/lib/contracts/auth";
import { handle, json, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { updateMe } from "@/lib/services/auth";

// GET /api/auth/me
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  return json({ user });
});

// PATCH /api/auth/me — { nickname?, photoKey?, contact1?, contact2? } → { user }
export const PATCH = handle(async (req) => {
  const user = await requireUser(req);
  const input = updateMeSchema.parse(await readJson(req));
  return json({ user: await updateMe(db, user.id, input) });
});
