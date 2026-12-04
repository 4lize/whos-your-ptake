import { db } from "@/lib/db";
import { acceptMissionSchema } from "@/lib/contracts/missions";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { acceptMission } from "@/lib/services/missions";

// POST /api/missions/:missionId/accept — เจ้าของเลือกคนทำ { doerId } (ไม่ใช่พี่ในบ้านนั้น = 404)
export const POST = handle<{ missionId: string }>(async (req, { params }) => {
  const missionId = parseId((await params).missionId);
  const user = await requireUser(req);
  const { doerId } = acceptMissionSchema.parse(await readJson(req));
  return json(await acceptMission(db, user.id, missionId, doerId, new Date()));
});
