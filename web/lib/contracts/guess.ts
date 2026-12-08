import { z } from "zod";
import { isoDateSchema } from "./common";
import { personRefSchema } from "./posts";

// ---------- ทายพี่เทค (spec 5.9, 6.7) — น้องเท่านั้น ----------

// PUT /api/pools/:poolId/guess
export const putGuessSchema = z.object({ seniorId: z.number().int().positive() }); // PoolMember.id ของพี่ที่ทาย
export type PutGuessInput = z.infer<typeof putGuessSchema>;

export const guessViewSchema = z.object({
  seniorId: z.number().int(),
  senior: personRefSchema, // โปรไฟล์จริง (ไม่มีอวตาร)
  updatedAt: isoDateSchema,
});
export type GuessView = z.infer<typeof guessViewSchema>;

export const putGuessResponseSchema = z.object({ guess: guessViewSchema });
export type PutGuessResponse = z.infer<typeof putGuessResponseSchema>;

// GET /api/pools/:poolId/guess — `correct` มีเฉพาะหลังวันเฉลย (null = ไม่ได้ทาย หรือไม่มีคู่)
export const getGuessResponseSchema = z.object({
  guess: guessViewSchema.nullable(),
  correct: z.boolean().nullable().optional(),
});
export type GetGuessResponse = z.infer<typeof getGuessResponseSchema>;
