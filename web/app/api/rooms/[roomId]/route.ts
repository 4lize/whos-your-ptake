import { db } from "@/lib/db";
import { handle, json, parseId } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { requireRoom, toRoomView } from "@/lib/services/chat";

// GET /api/rooms/:roomId — หัวห้อง: คุยกับใคร (ตามสิทธิ์), ส่ง/กระซิบได้ไหม · เข้าไม่ได้ = 404
export const GET = handle<{ roomId: string }>(async (req, { params }) => {
  const roomId = parseId((await params).roomId);
  const user = await requireUser(req);
  const now = new Date();
  const access = await requireRoom(db, roomId, user.id, now);
  return json({ room: toRoomView(access, now) });
});
