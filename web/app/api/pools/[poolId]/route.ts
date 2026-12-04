import { db } from "@/lib/db";
import { updatePoolSchema } from "@/lib/contracts/pools";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireAdmin, requireMember, requireUser } from "@/lib/auth/require";
import { getJoinCodes, updatePool } from "@/lib/services/pools";
import { needsAvatar, toMyMemberView, toPoolView } from "@/lib/views/pool-view";

// GET /api/pools/:poolId — ข้อมูลบ้าน + phase + บทบาทฉัน (+ รหัสเข้าบ้านเฉพาะผู้ดูแล)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  const now = new Date();
  return json({
    pool: toPoolView(pool, now),
    member: toMyMemberView(member),
    needsAvatar: needsAvatar(member),
    ...(member.isAdmin ? { codes: await getJoinCodes(db, poolId) } : {}),
  });
});

// PATCH /api/pools/:poolId — ผู้ดูแลแก้ { name?, description?, startAt?, endAt? } → { pool }
export const PATCH = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { pool } = await requireAdmin(user.id, poolId);
  const input = updatePoolSchema.parse(await readJson(req));
  return json({ pool: await updatePool(db, pool, input, new Date()) });
});
