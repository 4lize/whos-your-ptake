import { z } from "zod";
import { isoDateSchema } from "./common";

// ---------- คะแนนวิบากกรรม (spec 6.7, 7) ----------
export const karmaTypeSchema = z.enum([
  "MESSAGE",
  "POST",
  "MISSION_GIVER",
  "MISSION_DOER",
  "IMPERSONATOR",
  "GRANTER",
]);
export type KarmaTypeValue = z.infer<typeof karmaTypeSchema>;

// GET /api/pools/:poolId/karma/me
// today มีเฉพาะชนิดที่บทบาทนี้ได้แต้มได้ (น้อง = MESSAGE, POST) · used/cap = จำนวนครั้งวันนี้ · points = แต้มต่อครั้ง
export const karmaMeResponseSchema = z.object({
  total: z.number().int(),
  today: z.partialRecord(
    karmaTypeSchema,
    z.object({ used: z.number().int(), cap: z.number().int(), points: z.number().int() }),
  ),
  recent: z.array(
    z.object({ id: z.number().int(), type: karmaTypeSchema, points: z.number().int(), createdAt: isoDateSchema }),
  ), // ใหม่ → เก่า สูงสุด 20
});
export type KarmaMeResponse = z.infer<typeof karmaMeResponseSchema>;

// คะแนนของคนอื่น (ใช้ในหน้าโปรไฟล์): น้องดูพี่ก่อนเฉลย = { score: null, hidden: true } → หน้าเว็บแสดง "??"
export const scoreViewSchema = z.object({ score: z.number().int().nullable(), hidden: z.boolean() });
export type ScoreView = z.infer<typeof scoreViewSchema>;
