import { z } from "zod";
import { isoDateSchema } from "./common";
import { poolViewSchema } from "./pools";
import { personRefSchema } from "./posts";

// ---------- วันเฉลย (spec 5.4, 6.7) ----------

// POST /api/pools/:poolId/reveal — ผู้ดูแลเท่านั้น · confirmName ต้องตรงกับชื่อบ้าน (กันกดพลาด) · ย้อนกลับไม่ได้
export const revealSchema = z.object({ confirmName: z.string().trim().min(1, "พิมพ์ชื่อบ้านเพื่อยืนยัน").max(100) });
export type RevealInput = z.infer<typeof revealSchema>;

// POST /api/pools/:poolId/unreveal — ผู้ดูแลตั้งบ้านที่เฉลยแล้วกลับเป็น "ยังไม่เฉลย" (เจ้าของ 17:00)
// body ว่างได้ · endAt = วันจบใหม่ (ISO) — จำเป็นถ้าเลยวันจบเดิมแล้ว (เฉลยอัตโนมัติ) ไม่งั้น 400 END_REQUIRED
// สิทธิ์สวมรอยที่จบเพราะเฉลยไม่กลับมา · คำทาย คำใบ้ คะแนน ข้อความ คงเดิม → 200 { pool }
export const unrevealSchema = z.strictObject({ endAt: z.iso.datetime({ message: "endAt ต้องเป็นเวลา ISO" }).optional() });
export type UnrevealInput = z.infer<typeof unrevealSchema>;

export const revealResponseSchema = z.object({ pool: poolViewSchema });
export type RevealResponse = z.infer<typeof revealResponseSchema>;

// พี่ในหน้าผลเฉลย = ตัวจริง + อวตารที่ใช้
export const revealedSeniorSchema = personRefSchema.extend({
  avatarName: z.string().nullable(),
  avatarKey: z.string().nullable(),
  avatarUrl: z.string().nullable().optional(),
});
export type RevealedSenior = z.infer<typeof revealedSeniorSchema>;

// GET /api/pools/:poolId/reveal — สมาชิกทุกคน หลังเฉลยเท่านั้น (ก่อนนั้น 409 NOT_REVEALED)
export const revealResultSchema = z.object({
  revealedAt: isoDateSchema, // เวลาที่กดปุ่ม หรือเวลาสิ้นสุดบ้านถ้าเฉลยอัตโนมัติ
  pairs: z.array(
    z.object({
      pairingId: z.number().int(),
      senior: revealedSeniorSchema,
      junior: personRefSchema,
      guess: z.object({ guessed: personRefSchema, correct: z.boolean() }).nullable(), // null = น้องไม่ได้ทาย
    }),
  ),
  // ใครสวมรอยห้องไหน กี่ข้อความ (รวมทุกครั้งของคนเดิมในห้องเดิม) — ไม่มีเนื้อความ
  impersonations: z.array(
    z.object({
      roomId: z.number().int(),
      impersonator: personRefSchema,
      owner: revealedSeniorSchema, // พี่เจ้าของห้อง
      junior: personRefSchema,
      messageCount: z.number().int(),
    }),
  ),
});
export type RevealResult = z.infer<typeof revealResultSchema>;
