import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listRooms } from "@/lib/services/chat";

// GET /api/pools/:poolId/rooms — ห้องแชทที่ฉันเข้าได้ในบ้านนี้ (หน้าเว็บ poll ทุก ~15 วินาที)
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json({ rooms: await listRooms(db, pool, member, new Date()) });
});
