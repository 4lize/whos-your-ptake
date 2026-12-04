import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireMember, requireUser } from "@/lib/auth/require";
import { listHints } from "@/lib/services/hints";

// GET /api/pools/:poolId/hints — น้อง: คำใบ้ของคู่ตัวเอง (ล็อก/ปลด) · พี่: คำใบ้ที่เขียนต่อน้องแต่ละคน
export const GET = handle<{ poolId: string }>(async (req, { params }) => {
  const poolId = parseId((await params).poolId);
  const user = await requireUser(req);
  const { member, pool } = await requireMember(user.id, poolId);
  return json(await listHints(db, pool, member, new Date()));
});
