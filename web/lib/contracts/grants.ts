import { z } from "zod";
import { isoDateSchema } from "./common";
import { personRefSchema } from "./posts";
import { avatarRefSchema } from "./rooms";

// ---------- สวมรอย (spec 6.5, กฎ 5.2) ----------

// POST /api/pools/:poolId/grants — พี่ขอสวมรอยในห้องคู่ของพี่คนอื่น
export const requestGrantSchema = z.object({ pairingId: z.number().int().positive() });
export type RequestGrantInput = z.infer<typeof requestGrantSchema>;

// GET /api/pools/:poolId/grants?as=granter|impersonator (ไม่ใส่ = ทั้งสองแบบ)
export const listGrantsQuerySchema = z.object({ as: z.enum(["granter", "impersonator"]).optional() });

// สถานะที่ "คำนวณแล้ว" (ฐานข้อมูลอาจยังเป็น ACTIVE ทั้งที่หมดเวลาแล้ว)
export const grantStatusSchema = z.enum(["PENDING", "ACTIVE", "EXPIRED", "ENDED_BY_REVEAL", "DECLINED", "ENDED"]);
export type GrantStatusName = z.infer<typeof grantStatusSchema>;
export const grantEndReasonSchema = z.enum(["REVOKED", "STOPPED", "EXPIRED", "REVEAL", "PAIR_CHANGED"]);

export const grantViewSchema = z.object({
  id: z.number().int(),
  poolId: z.number().int(),
  pairingId: z.number().int(),
  myPart: z.enum(["GRANTER", "IMPERSONATOR"]), // ฉันเป็นพี่เจ้าของ หรือคนขอสวมรอย
  status: grantStatusSchema,
  endReason: grantEndReasonSchema.nullable(),
  requestedAt: isoDateSchema,
  acceptedAt: isoDateSchema.nullable(),
  expiresAt: isoDateSchema.nullable(), // หน้าเว็บนับถอยหลังจากค่านี้
  endedAt: isoDateSchema.nullable(),
  roomId: z.number().int().nullable(), // คนสวมรอยได้เฉพาะตอน ACTIVE
  avatar: avatarRefSchema, // อวตารที่จะสวม
  senior: personRefSchema, // พี่เจ้าของคู่
  junior: personRefSchema,
  impersonator: personRefSchema,
});
export type GrantView = z.infer<typeof grantViewSchema>;

export const grantResponseSchema = z.object({ grant: grantViewSchema });
export type GrantResponse = z.infer<typeof grantResponseSchema>;
export const grantListResponseSchema = z.object({ grants: z.array(grantViewSchema) }); // ใหม่ → เก่า
export type GrantListResponse = z.infer<typeof grantListResponseSchema>;
