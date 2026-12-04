import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { cancelMission } from "@/lib/services/missions";

// POST /api/missions/:missionId/cancel — เจ้าของหรือคนทำยกเลิก (ไม่ใช่พี่ในบ้านนั้น = 404)
export const POST = handle<{ missionId: string }>(async (req, { params }) => {
  const missionId = parseId((await params).missionId);
  const user = await requireUser(req);
  return json(await cancelMission(db, user.id, missionId, new Date()));
});
