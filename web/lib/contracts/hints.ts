import { z } from "zod";
import { isoDateSchema } from "./common";
import { personRefSchema } from "./posts";

// ---------- คำใบ้ (spec 5.8, 6.7) ----------

// PUT /api/pairings/:pairingId/hints/:level  (level = 1 หรือ 2)
export const putHintSchema = z.object({
  body: z.string().trim().min(1, "กรุณาเขียนคำใบ้").max(500, "คำใบ้ยาวเกิน 500 ตัวอักษร"),
});
export type PutHintInput = z.infer<typeof putHintSchema>;
// ที่ backend Express รับจริง: ข้อความหรือรูปอย่างน้อยหนึ่ง · PUT = แทนทั้งอัน (ไม่ส่ง imageUrl = ลบรูป)
export type PutHintRequest = { body?: string | null; imageUrl?: string | null };

export const hintLevelSchema = z.union([z.literal(1), z.literal(2)]);

export const putHintResponseSchema = z.object({
  hint: z.object({ pairingId: z.number().int(), level: hintLevelSchema, body: z.string().nullable(), imageUrl: z.string().nullable().optional(), updatedAt: isoDateSchema }),
});
export type PutHintResponse = z.infer<typeof putHintResponseSchema>;

// GET /api/pools/:poolId/hints — รูปแบบต่างกันตามบทบาท (ดู field `role`)
// น้อง: ถ้ายังล็อกหรือพี่ยังไม่เขียน "ไม่มี key body" เลย · ยังไม่มีคู่ = hints: []
export const juniorHintSchema = z.object({
  level: hintLevelSchema,
  threshold: z.number().int(), // คะแนนที่ต้องมี (50 / 100)
  written: z.boolean(),
  unlocked: z.boolean(),
  body: z.string().optional(), // คำใบ้ที่มีแต่รูปจะไม่มี body
  imageUrl: z.string().optional(), // ล็อกอยู่ = ไม่มี key นี้
});
export type JuniorHint = z.infer<typeof juniorHintSchema>;

// พี่: เห็นข้อความที่ตัวเองเขียนเสมอ (null = ยังไม่เขียน) · unlocked = น้องคนนั้นเปิดอ่านได้แล้วหรือยัง
export const seniorHintSchema = z.object({
  level: hintLevelSchema,
  threshold: z.number().int(),
  written: z.boolean(),
  unlocked: z.boolean(),
  body: z.string().nullable(), // written = true แต่ body = null คือคำใบ้ที่มีแต่รูป
  imageUrl: z.string().nullable().optional(),
});
export type SeniorHint = z.infer<typeof seniorHintSchema>;

export const hintsResponseSchema = z.discriminatedUnion("role", [
  z.object({ role: z.literal("JUNIOR"), score: z.number().int(), hints: z.array(juniorHintSchema) }),
  z.object({
    role: z.literal("SENIOR"),
    juniors: z.array(
      z.object({
        pairingId: z.number().int(),
        junior: personRefSchema,
        score: z.number().int(),
        hints: z.array(seniorHintSchema),
      }),
    ),
  }),
]);
export type HintsResponse = z.infer<typeof hintsResponseSchema>;
