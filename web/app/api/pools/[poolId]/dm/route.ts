import { db } from "@/lib/db";
import { openDirectSchema } from "@/lib/contracts/rooms";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { openDirectRoom } from "@/lib/services/direct";

// POST /api/pools/:poolId/dm { targetMemberId } — เปิดห้องตัวจริงกับสมาชิกคนนั้น (มีอยู่แล้ว = ห้องเดิม)
// 201 = สร้างใหม่ · 200 = มีอยู่แล้ว → { room }
export const POST = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member } = await requireMember(user.id, poolId);
  const { targetMemberId } = openDirectSchema.parse(await readJson(req));
  const { room, created } = await openDirectRoom(db, poolId, member, targetMemberId, new Date());
  return json({ room }, created ? 201 : 200);
});
