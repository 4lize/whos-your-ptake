import { z } from "zod";
import { isoDateSchema } from "./common";
import { personRefSchema } from "./posts";

// ---------- ห้องแชท + ข้อความ (spec 6.4, กฎ 5.1–5.3) ----------

// อวตารของพี่เจ้าของห้อง (null = พี่ยังไม่ได้ตั้ง → หน้าเว็บแสดงรูป/ชื่อกลางๆ)
export const avatarRefSchema = z.object({
  avatarName: z.string().nullable(),
  avatarKey: z.string().nullable(),
});
export type AvatarRef = z.infer<typeof avatarRefSchema>;

// "ใครพูด" ที่ผู้อ่านเห็น: ฝั่งพี่ = อวตารเสมอ · ฝั่งน้อง = โปรไฟล์จริงของน้อง
export const chatSenderSchema = z.discriminatedUnion("as", [
  avatarRefSchema.extend({ as: z.literal("AVATAR") }),
  personRefSchema.extend({ as: z.literal("MEMBER") }),
]);
export type ChatSender = z.infer<typeof chatSenderSchema>;

export const messageViewSchema = z.object({
  id: z.number().int(),
  roomId: z.number().int(),
  body: z.string(),
  isWhisper: z.boolean(),
  createdAt: isoDateSchema,
  side: z.enum(["SENIOR", "JUNIOR"]), // ใช้จัดซ้าย/ขวา
  isMine: z.boolean(),
  sender: chatSenderSchema,
  // มีเฉพาะผู้อ่านที่มีสิทธิ์รู้ว่า "ข้อความนี้สวมรอย" (พี่เจ้าของ, คนส่งเอง, น้องหลังเฉลย)
  impersonatedBy: personRefSchema.optional(),
  // มีเฉพาะน้องหลังเฉลย: ตัวจริงของคนที่พิมพ์ข้อความฝั่งพี่
  realSender: personRefSchema.optional(),
});
export type MessageView = z.infer<typeof messageViewSchema>;

// GET /api/rooms/:roomId/messages?after=<messageId>
export const listMessagesQuerySchema = z.object({
  after: z.coerce.number().int().min(0).optional(), // ไม่ใส่ = 30 ข้อความล่าสุด
});
export const messagesResponseSchema = z.object({
  messages: z.array(messageViewSchema), // เรียงเก่า → ใหม่
  serverTime: isoDateSchema,
});
export type MessagesResponse = z.infer<typeof messagesResponseSchema>;

// POST /api/rooms/:roomId/messages → 201 { message }
export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "กรุณาพิมพ์ข้อความ").max(2000, "ยาวเกิน 2000 ตัวอักษร"),
  isWhisper: z.boolean().default(false),
});
export type SendMessageInput = z.input<typeof sendMessageSchema>;
export const sendMessageResponseSchema = z.object({ message: messageViewSchema });
export type SendMessageResponse = z.infer<typeof sendMessageResponseSchema>;

// ห้องหนึ่งห้องในมุมมองของฉัน
export const roomViewSchema = z.object({
  id: z.number().int(),
  poolId: z.number().int(),
  pairingId: z.number().int().nullable(), // null สำหรับน้อง
  mySeat: z.enum(["SENIOR", "JUNIOR", "IMPERSONATOR"]),
  avatar: avatarRefSchema, // อวตารของพี่เจ้าของห้อง
  counterpart: chatSenderSchema, // คนที่ฉันกำลังคุยด้วย
  revealedSenior: personRefSchema.optional(), // น้องหลังเฉลย: ตัวจริงของพี่
  closed: z.boolean(), // คู่เก่าหลังย้ายคู่: อ่านได้ ส่งไม่ได้
  canSend: z.boolean(),
  canWhisper: z.boolean(),
  // มีเมื่อมีคนสวมรอยอยู่: พี่เจ้าของเห็น impersonator, คนสวมรอยเห็นแค่เวลาหมดสิทธิ์ · น้องไม่มีเลย
  grant: z
    .object({ id: z.number().int(), expiresAt: isoDateSchema, impersonator: personRefSchema.optional() })
    .optional(),
});
export type RoomView = z.infer<typeof roomViewSchema>;

// GET /api/rooms/:roomId → { room }
export const roomResponseSchema = z.object({ room: roomViewSchema });
export type RoomResponse = z.infer<typeof roomResponseSchema>;

// GET /api/pools/:poolId/rooms → { rooms }  (lastMessage ผ่านตัวกรองกระซิบแล้ว)
export const roomListItemSchema = roomViewSchema.extend({ lastMessage: messageViewSchema.nullable() });
export type RoomListItem = z.infer<typeof roomListItemSchema>;
export const roomListResponseSchema = z.object({ rooms: z.array(roomListItemSchema) });
export type RoomListResponse = z.infer<typeof roomListResponseSchema>;
