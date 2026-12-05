import { z } from "zod";
import { isoDateSchema } from "./common";
import { missionStatusSchema, missionTagSchema, personRefSchema } from "./posts";

// ---------- ห้องแชท + ข้อความ (spec 6.4, กฎ 5.1–5.3) ----------

// อวตารของพี่เจ้าของห้อง (null = พี่ยังไม่ได้ตั้ง → หน้าเว็บแสดงรูป/ชื่อกลางๆ)
export const avatarRefSchema = z.object({
  avatarName: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().nullable().optional(), // รูปที่อัปเอง (มีค่า = ใช้แทน avatarKey) · เห็นได้เท่ากับ avatarKey
});
export type AvatarRef = z.infer<typeof avatarRefSchema>;

// "ใครพูด" ที่ผู้อ่านเห็น: ฝั่งพี่ = อวตารเสมอ · ฝั่งน้อง = โปรไฟล์จริงของน้อง
export const chatSenderSchema = z.discriminatedUnion("as", [
  avatarRefSchema.extend({ as: z.literal("AVATAR") }),
  personRefSchema.extend({ as: z.literal("MEMBER") }),
]);
export type ChatSender = z.infer<typeof chatSenderSchema>;

export const messageKindSchema = z.enum(["TEXT", "MISSION_CARD"]);
export type MessageKindName = z.infer<typeof messageKindSchema>;

// การ์ดภารกิจในห้องตัวจริงพี่↔พี่ (kind = MISSION_CARD): ผู้ส่ง = พี่ที่กด "สนใจ" · ข้อมูลภารกิจ "สด" ทุกครั้งที่อ่าน (สถานะเปลี่ยนตามจริง)
export const missionCardSchema = z.object({
  missionId: z.number().int(),
  postId: z.number().int(),
  title: z.string(),
  tag: missionTagSchema,
  status: missionStatusSchema,
  body: z.string(), // ข้อความเต็มของโพสต์ต้นทาง (หน้าเว็บตัด/เลื่อนเอง)
  imageUrl: z.string().nullable().optional(), // รูปของโพสต์ต้นทาง
  createdAt: isoDateSchema, // เวลาที่ลงโพสต์ภารกิจ
  owner: personRefSchema,
  doerId: z.number().int().nullable(), // memberId ของคนที่ถูกเลือกทำ (null = ยังไม่เลือก)
  // ปุ่ม "ตอบรับ" แสดงเมื่อ true = ผู้อ่านคือเจ้าของ + ภารกิจยัง OPEN + Tag ไม่ใช่ปลอมตัว · กดแล้วเรียก POST /api/missions/:missionId/accept { doerId: acceptDoerId }
  canAccept: z.boolean(),
  acceptDoerId: z.number().int(), // memberId ของพี่ที่กดสนใจ (= ผู้ส่งการ์ด)
});
export type MissionCard = z.infer<typeof missionCardSchema>;

export const messageViewSchema = z.object({
  id: z.number().int(),
  roomId: z.number().int(),
  kind: messageKindSchema, // MISSION_CARD = การ์ดภารกิจในห้องตัวจริงพี่↔พี่ (มี card)
  card: missionCardSchema.optional(), // เฉพาะ kind = MISSION_CARD
  body: z.string(),
  isWhisper: z.boolean(),
  createdAt: isoDateSchema,
  // ใช้จัดซ้าย/ขวา (ห้องตัวจริง DIRECT: ข้อความของฉัน = "SENIOR", ของอีกฝ่าย = "JUNIOR" คู่กับ mySeat "SENIOR" — เพื่อให้ตรรกะซ้าย/ขวาเดียวกัน ไม่ได้หมายถึงบทบาท)
  side: z.enum(["SENIOR", "JUNIOR"]),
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
export const roomTypeSchema = z.enum(["PAIR", "DIRECT", "AVATAR"]);
export type RoomTypeName = z.infer<typeof roomTypeSchema>;

export const roomViewSchema = z.object({
  id: z.number().int(),
  poolId: z.number().int(),
  // PAIR = ห้องคู่ (อวตารพี่ ↔ น้อง, สวมรอย/กระซิบได้) · DIRECT = ห้องตัวจริง 2 คน (ไม่มีกระซิบ/สวมรอย)
  // AVATAR = พี่ใช้อวตารคุยกับน้องที่ไม่ใช่คู่ (ซ่อนตัวจริงแบบห้องคู่ · ไม่มีกระซิบ/สวมรอย) ห้ามปฏิบัติเหมือน DIRECT
  type: roomTypeSchema,
  pairingId: z.number().int().nullable(), // null สำหรับน้อง และห้อง DIRECT / AVATAR
  // DIRECT: เป็น "SENIOR" เสมอ (คู่กับ message.side) · ใช้ counterpartRole ดูบทบาทอีกฝ่าย
  mySeat: z.enum(["SENIOR", "JUNIOR", "IMPERSONATOR"]),
  counterpartRole: z.enum(["SENIOR", "JUNIOR"]).optional(), // เฉพาะห้อง DIRECT: บทบาทอีกฝ่ายในบ้าน
  avatar: avatarRefSchema, // อวตารของพี่เจ้าของห้อง
  counterpart: chatSenderSchema, // คนที่ฉันกำลังคุยด้วย
  revealedSenior: personRefSchema.optional(), // น้องหลังเฉลย: ตัวจริงของพี่
  closed: z.boolean(), // คู่เก่าหลังย้ายคู่: อ่านได้ ส่งไม่ได้
  // เฉพาะห้อง AVATAR ที่ส่งไม่ได้: NOW_PAIRED = สองคนนี้เป็นคู่กันแล้ว ให้คุยในห้องคู่ · UNAVAILABLE = อีกกรณี
  blocked: z.enum(["NOW_PAIRED", "UNAVAILABLE"]).optional(),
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

// ---------- POST /api/pools/:poolId/dm → { room } (หาห้องเดิมหรือสร้างใหม่: 201 ตอนสร้าง, 200 ตอนมีอยู่แล้ว) ----------
// สมาชิกทุกคนทักกันได้ รวมถึงพี่เริ่มทักน้องก่อน (เจ้าของ 2026-12-05) · ทักตัวเองไม่ได้ (403 DM_NOT_ALLOWED)
export const openDirectSchema = z.object({ targetMemberId: z.number().int().positive() });
export type OpenDirectInput = z.infer<typeof openDirectSchema>;
export const openDirectResponseSchema = z.object({ room: roomViewSchema });
export type OpenDirectResponse = z.infer<typeof openDirectResponseSchema>;

// ---------- POST /api/pools/:poolId/avatar-chat → { room } (พี่ทักน้องด้วยอวตาร: 201 ตอนสร้าง, 200 ตอนมีอยู่แล้ว) ----------
// เป็นคู่กันอยู่ = ได้ห้อง PAIR · ไม่ใช่ = ห้อง AVATAR · ไม่มีสิทธิ์ 403 AVATAR_CHAT_NOT_ALLOWED
export const openAvatarChatSchema = openDirectSchema;
export const openAvatarChatResponseSchema = openDirectResponseSchema;
