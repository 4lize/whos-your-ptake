import { handle, json } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";

// GET /api/auth/me
export const GET = handle(async (req) => {
  const user = await requireUser(req);
  return json({ user });
});
