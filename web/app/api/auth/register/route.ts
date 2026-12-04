import { db } from "@/lib/db";
import { registerSchema } from "@/lib/contracts/auth";
import { handle, json, readJson } from "@/lib/http";
import { sessionCookie, signSession } from "@/lib/auth/session";
import { register } from "@/lib/services/auth";

// POST /api/auth/register — สมัครแล้วล็อกอินให้เลย (ตั้ง cookie)
export const POST = handle(async (req) => {
  const input = registerSchema.parse(await readJson(req));
  const user = await register(db, input);
  const token = await signSession(user.id);
  return json({ user }, 201, { headers: { "Set-Cookie": sessionCookie(token) } });
});
