import { z } from "zod";
import { isoDateSchema, memberRoleSchema, poolPhaseSchema } from "./common";

// ---------- POST /api/pools ----------
export const createPoolSchema = z
  .object({
    name: z.string().trim().min(1, "กรุณาตั้งชื่อบ้าน").max(100),
    description: z.string().trim().max(500).optional(),
    startAt: z.iso.datetime({ message: "startAt ต้องเป็นเวลา ISO เช่น 2026-12-04T01:00:00.000Z" }),
    endAt: z.iso.datetime({ message: "endAt ต้องเป็นเวลา ISO" }),
  })
  .refine((v) => new Date(v.startAt) < new Date(v.endAt), {
    message: "เวลาเริ่มต้องอยู่ก่อนเวลาสิ้นสุด",
    path: ["endAt"],
  });
export type CreatePoolInput = z.infer<typeof createPoolSchema>;

// ---------- PATCH /api/pools/:poolId (ผู้ดูแล) ----------
// ส่งเฉพาะช่องที่จะแก้ · วันที่ค่าเท่าเดิมถือว่าไม่แก้ (เทียบถึงมิลลิวินาที)
export const updatePoolSchema = z.object({
  name: z.string().trim().min(1, "กรุณาตั้งชื่อบ้าน").max(100).optional(),
  description: z.string().trim().max(500).optional(),
  startAt: z.iso.datetime({ message: "startAt ต้องเป็นเวลา ISO" }).optional(),
  endAt: z.iso.datetime({ message: "endAt ต้องเป็นเวลา ISO" }).optional(),
});
export type UpdatePoolInput = z.infer<typeof updatePoolSchema>;

// ---------- POST /api/pools/:poolId/codes/regenerate (ผู้ดูแล) → { codes } ----------
export const regenerateCodeSchema = z.object({ role: z.enum(["SENIOR", "JUNIOR"]) });
export type RegenerateCodeInput = z.infer<typeof regenerateCodeSchema>;

// ช่องอวตาร (ใช้ร่วมกันทั้งตอนเข้าบ้านและตั้งทีหลัง)
const setAvatarFields = {
  avatarName: z.string().trim().min(1, "กรุณาตั้งชื่ออวตาร").max(40),
  // รหัสรูป preset (ไม่มีอัปโหลดใน P0) — ตัวพิมพ์เล็ก ตัวเลข - _
  avatarKey: z.string().trim().regex(/^[a-z0-9_-]{1,40}$/, "avatarKey ไม่ถูกต้อง"),
};

// ---------- POST /api/pools/join ----------
// รหัสพี่: ช่องอวตารไม่บังคับ ที่ว่างระบบสุ่มให้ (ชื่อ "พี่" + เลข 4 หลัก, รูปจากชุด) · รหัสน้อง: ช่องนี้ถูกเมิน
// askAvatar: true = ถ้าเป็นรหัสพี่และอวตารยังไม่ครบ ให้ตอบ 400 AVATAR_REQUIRED ก่อน (หน้าเว็บใช้เปิดขั้นตั้งอวตาร)
export const joinPoolSchema = z.object({
  code: z.string().trim().min(1, "กรุณากรอกรหัสเข้าบ้าน").max(40),
  avatarName: setAvatarFields.avatarName.optional(),
  avatarKey: setAvatarFields.avatarKey.optional(),
  avatarUrl: z.string().max(500).optional(), // url จาก POST /api/uploads แทนรูปชุดได้ (backend Express)
  askAvatar: z.boolean().optional(),
});
export type JoinPoolInput = z.infer<typeof joinPoolSchema>;

// ---------- PATCH /api/pools/:poolId/members/me ----------
export const setAvatarSchema = z.object({ ...setAvatarFields, avatarUrl: z.string().max(500).nullable().optional() });
export type SetAvatarInput = z.infer<typeof setAvatarSchema>;
// ที่ backend Express รับจริง: ชื่อ + รูปอย่างน้อยหนึ่ง (ไม่ส่งรูปเลย = ใช้รูปเดิม) · ใช้กับ PATCH members/me และย้ายกลับกล่องยังไม่จับคู่
export type AvatarRequest = { avatarName: string; avatarKey?: string; avatarUrl?: string | null };

// ---------- responses ----------
export const poolViewSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  description: z.string(),
  startAt: isoDateSchema,
  endAt: isoDateSchema,
  phase: poolPhaseSchema, // UPCOMING | RUNNING | REVEALED (คำนวณตอนอ่าน)
  createdAt: isoDateSchema,
});
export type PoolView = z.infer<typeof poolViewSchema>;

// สมาชิก "ตัวฉันเอง" ในบ้านนั้น
export const myMemberViewSchema = z.object({
  id: z.number().int(),
  poolId: z.number().int(),
  role: memberRoleSchema,
  isAdmin: z.boolean(),
  avatarName: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().nullable().optional(), // เห็นได้เท่ากับ avatarKey
  joinedAt: isoDateSchema,
});
export type MyMemberView = z.infer<typeof myMemberViewSchema>;

// รหัสเข้าบ้าน (เห็นเฉพาะผู้ดูแล)
export const joinCodesSchema = z.object({ senior: z.string(), junior: z.string() });
export type JoinCodes = z.infer<typeof joinCodesSchema>;

// POST /api/pools → 201
export const createPoolResponseSchema = z.object({
  pool: poolViewSchema,
  codes: joinCodesSchema,
  member: myMemberViewSchema,
  needsAvatar: z.boolean(),
});
export type CreatePoolResponse = z.infer<typeof createPoolResponseSchema>;

// GET /api/pools → { pools }
export const myPoolItemSchema = z.object({
  pool: poolViewSchema,
  member: myMemberViewSchema,
});
export type MyPoolItem = z.infer<typeof myPoolItemSchema>;

// GET /api/pools/:poolId → { pool, member, codes? }  (codes = ผู้ดูแลเท่านั้น)
export const poolDetailResponseSchema = z.object({
  pool: poolViewSchema,
  member: myMemberViewSchema,
  codes: joinCodesSchema.optional(),
  needsAvatar: z.boolean(),
});
export type PoolDetailResponse = z.infer<typeof poolDetailResponseSchema>;

// POST /api/pools/join → 201
export const joinPoolResponseSchema = z.object({
  pool: poolViewSchema,
  member: myMemberViewSchema,
  needsAvatar: z.boolean(),
});
export type JoinPoolResponse = z.infer<typeof joinPoolResponseSchema>;

// ---------- members ----------
// รายชื่อสมาชิก: โปรไฟล์จริงเห็นทุกคน, อวตาร (avatarName/avatarKey) เป็น null ถ้าผู้ดูไม่มีสิทธิ์เห็น
export const memberViewSchema = z.object({
  id: z.number().int(),
  role: memberRoleSchema,
  isAdmin: z.boolean(),
  isMe: z.boolean(),
  realName: z.string(),
  nickname: z.string(),
  photoKey: z.string().nullable(),
  photoUrl: z.string().nullable().optional(), // รูปที่อัปเอง (มีค่า = ใช้แทน photoKey) · เห็นได้เท่ากับ photoKey
  avatarName: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().nullable().optional(), // เห็นได้เท่ากับ avatarKey
});
export type MemberView = z.infer<typeof memberViewSchema>;

export const listMembersQuerySchema = z.object({ role: memberRoleSchema.optional() });

// PATCH /api/pools/:poolId/members/:memberId (ผู้ดูแล) { isAdmin } → { member: MemberView }
// บทบาทเปลี่ยนไม่ได้: ช่องอื่น (เช่น role) ถูกปฏิเสธ ไม่ใช่แค่เมิน
export const updateMemberSchema = z.strictObject({ isAdmin: z.boolean() });
export type UpdateMemberInput = z.infer<typeof updateMemberSchema>;
export const updateMemberResponseSchema = z.object({ member: memberViewSchema });
export type UpdateMemberResponse = z.infer<typeof updateMemberResponseSchema>;

// GET /api/pools/:poolId/members/:memberId/juniors
export const juniorOfSchema = z.object({
  pairingId: z.number().int(),
  junior: memberViewSchema,
});
export type JuniorOf = z.infer<typeof juniorOfSchema>;

// GET /api/pools/:poolId/members/:memberId → โปรไฟล์จริง + คะแนน (score = null + hidden: true ถ้ายังไม่มีสิทธิ์เห็น)
export const memberProfileResponseSchema = z.object({
  member: memberViewSchema.extend({ contact1: z.string().nullable(), contact2: z.string().nullable() }),
  score: z.number().int().nullable(),
  hidden: z.boolean(),
});
export type MemberProfileResponse = z.infer<typeof memberProfileResponseSchema>;

// PATCH /api/pools/:poolId → { pool }
export const updatePoolResponseSchema = z.object({ pool: poolViewSchema });
export type UpdatePoolResponse = z.infer<typeof updatePoolResponseSchema>;

export const regenerateCodeResponseSchema = z.object({ codes: joinCodesSchema });
export type RegenerateCodeResponse = z.infer<typeof regenerateCodeResponseSchema>;
