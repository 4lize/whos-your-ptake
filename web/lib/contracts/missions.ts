import { z } from "zod";
import { isoDateSchema } from "./common";
import { karmaResultSchema, missionStatusSchema, missionTagSchema, personRefSchema } from "./posts";

// ---------- ภารกิจ (spec 6.6) — ทุก endpoint นี้: ไม่ใช่พี่ = 404 ----------

// GET /api/pools/:poolId/missions?view=open|asked|taken
export const listMissionsQuerySchema = z.object({
  view: z.enum(["open", "asked", "taken"]).default("open"),
});
export type ListMissionsQuery = z.infer<typeof listMissionsQuerySchema>;

// POST /api/missions/:missionId/accept
export const acceptMissionSchema = z.object({ doerId: z.number().int().positive() });
export type AcceptMissionInput = z.infer<typeof acceptMissionSchema>;

export const missionViewSchema = z.object({
  id: z.number().int(),
  postId: z.number().int(),
  title: z.string(),
  tag: missionTagSchema,
  status: missionStatusSchema,
  body: z.string(),
  imageUrl: z.string().nullable().optional(),
  createdAt: isoDateSchema,
  owner: personRefSchema,
  doer: personRefSchema.nullable(),
  isOwner: z.boolean(),
  isDoer: z.boolean(),
  iAmInterested: z.boolean(),
  interestCount: z.number().int(),
  // เฉพาะเจ้าของเห็นรายชื่อคนที่กด "รับภารกิจนี้" (เอาไว้เลือกคนทำ)
  candidates: z.array(personRefSchema).optional(),
  acceptedAt: isoDateSchema.nullable(),
  submittedAt: isoDateSchema.nullable(),
  confirmedAt: isoDateSchema.nullable(),
  cancelledAt: isoDateSchema.nullable(),
});
export type MissionView = z.infer<typeof missionViewSchema>;

export const missionResponseSchema = z.object({ mission: missionViewSchema });
export const missionListResponseSchema = z.object({ missions: z.array(missionViewSchema) });
export const confirmMissionResponseSchema = z.object({
  mission: missionViewSchema,
  karma: z.object({ giver: karmaResultSchema, doer: karmaResultSchema }),
});
export type ConfirmMissionResponse = z.infer<typeof confirmMissionResponseSchema>;
