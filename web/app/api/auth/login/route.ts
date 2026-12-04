import { db } from "@/lib/db";
import { loginSchema } from "@/lib/contracts/auth";
import { handle, json, readJson } from "@/lib/http";
import { sessionCookie, signSession } from "@/lib/auth/session";
import { login } from "@/lib/services/auth";

// POST /api/auth/login
export const POST = handle(async (req) => {
  const input = loginSchema.parse(await readJson(req));
  const user = await login(db, input);
  const token = await signSession(user.id);
  return json({ user }, 200, { headers: { "Set-Cookie": sessionCookie(token) } });
});
