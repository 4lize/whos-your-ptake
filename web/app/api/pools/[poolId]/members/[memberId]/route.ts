import { db } from "@/lib/db";
import { updateMemberSchema } from "@/lib/contracts/pools";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireAdmin, requireMember, requireUser } from "@/lib/auth/require";
import { getMemberProfile, updateMember } from "@/lib/services/members";

// GET /api/pools/:poolId/members/:memberId — โปรไฟล์ + คะแนน (น้องดูคะแนนพี่ก่อนเฉลยไม่ได้)
export const GET = handle<{ poolId: string; memberId: string }>(async (req, { params }) => {
  const p = await params;
  const poolId = parseId(p.poolId);
  const memberId = parseId(p.memberId, "member");
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await getMemberProfile(db, pool, member, memberId, new Date()));
});

// PATCH — ผู้ดูแลเปลี่ยน { role?, isAdmin? } ของสมาชิก (ก่อนเริ่ม) → { member }
export const PATCH = handle<{ poolId: string; memberId: string }>(async (req, { params }) => {
  const p = await params;
  const poolId = parseId(p.poolId);
  const memberId = parseId(p.memberId, "member");
  const user = await requireUser(req);
  const { member } = await requireAdmin(user.id, poolId);
  const input = updateMemberSchema.parse(await readJson(req));
  return json({ member: await updateMember(db, poolId, member, memberId, input, new Date()) });
});
