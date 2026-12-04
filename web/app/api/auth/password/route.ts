import { db } from "@/lib/db";
import { changePasswordSchema } from "@/lib/contracts/auth";
import { handle, json, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { changePassword } from "@/lib/services/auth";

// POST /api/auth/password { currentPassword, newPassword } → { ok: true } — เปลี่ยนรหัสผ่านตอนล็อกอินอยู่
export const POST = handle(async (req) => {
  const user = await requireUser(req);
  const input = changePasswordSchema.parse(await readJson(req));
  await changePassword(db, user.id, input);
  return json({ ok: true });
});
