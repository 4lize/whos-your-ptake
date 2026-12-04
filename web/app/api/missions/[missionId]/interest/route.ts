import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { expressInterest } from "@/lib/services/missions";

// POST /api/missions/:missionId/interest — พี่ที่ไม่ใช่เจ้าของกด "รับภารกิจนี้" (ไม่ใช่พี่ในบ้านนั้น = 404)
export const POST = handle<{ missionId: string }>(async (req, { params }) => {
  const missionId = parseId((await params).missionId);
  const user = await requireUser(req);
  return json(await expressInterest(db, user.id, missionId, new Date()));
});
