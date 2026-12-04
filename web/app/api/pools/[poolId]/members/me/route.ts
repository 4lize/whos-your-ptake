import { db } from "@/lib/db";
import { setAvatarSchema } from "@/lib/contracts/pools";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { setAvatar } from "@/lib/services/members";

// PATCH /api/pools/:poolId/members/me — พี่ตั้งชื่อ + รูปอวตาร (ก่อนเริ่มเท่านั้น)
export const PATCH = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const input = setAvatarSchema.parse(await readJson(req));
  return json({ member: await setAvatar(db, pool, member, input, new Date()) });
});
