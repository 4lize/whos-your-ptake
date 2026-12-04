import { db } from "@/lib/db";
import { setAvatarSchema } from "@/lib/contracts/pools";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { leaveHouse, setAvatar } from "@/lib/services/members";

// PATCH /api/pools/:poolId/members/me — พี่ตั้งชื่อ + รูปอวตาร (แก้ได้ทุกช่วง)
export const PATCH = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const input = setAvatarSchema.parse(await readJson(req));
  return json({ member: await setAvatar(db, pool, member, input) });
});

// DELETE /api/pools/:poolId/members/me — ออกจากบ้าน → { ok: true } (409 LAST_ADMIN / PAIRED ดูกฎที่ leaveHouse)
export const DELETE = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  await leaveHouse(db, pool, member.id, new Date());
  return json({ ok: true });
});
