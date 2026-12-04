import { db } from "@/lib/db";
import { listMessagesQuerySchema, sendMessageSchema } from "@/lib/contracts/rooms";
import { handle, json, parseId, readJson } from "@/lib/http";
import { requireUser } from "@/lib/auth/require";
import { listMessages, requireRoom, requireRoomToSend, sendMessage } from "@/lib/services/chat";

// GET /api/rooms/:roomId/messages?after=<id> — polling (หน้าเว็บเรียกทุก ~3 วินาทีตอนเปิดห้องอยู่)
export const GET = handle<{ roomId: string }>(async (req, { params }) => {
  const roomId = parseId((await params).roomId);
  const user = await requireUser(req);
  const now = new Date();
  const access = await requireRoom(db, roomId, user.id, now);
  const { after } = listMessagesQuerySchema.parse(Object.fromEntries(new URL(req.url).searchParams));
  return json({ messages: await listMessages(db, access, after, now), serverTime: now.toISOString() });
});

// POST /api/rooms/:roomId/messages { body, isWhisper? }
export const POST = handle<{ roomId: string }>(async (req, { params }) => {
  const roomId = parseId((await params).roomId);
  const user = await requireUser(req);
  const now = new Date();
  const access = await requireRoomToSend(db, roomId, user.id, now);
  const input = sendMessageSchema.parse(await readJson(req));
  return json({ message: await sendMessage(db, access, input, now) }, 201);
});
