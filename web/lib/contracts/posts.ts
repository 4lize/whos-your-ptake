import { z } from "zod";
import { isoDateSchema } from "./common";

// ---------- โพสต์ + ภารกิจ (spec 6.6) ----------
// คนในโพสต์/ภารกิจ = พี่/น้องด้วยกันรู้จักกันด้วยชื่อจริงอยู่แล้ว (รายชื่อสมาชิกก็เปิดชื่อจริง) — ไม่เปิดอีเมล/รหัสผ่านเด็ดขาด
export const personRefSchema = z.object({
  memberId: z.number().int(),
  realName: z.string(),
  nickname: z.string(),
  photoKey: z.string().nullable(),
  photoUrl: z.string().nullable().optional(), // รูปที่อัปเอง (มีค่า = ใช้แทน photoKey) · เห็นได้เท่ากับ photoKey
});
export type PersonRef = z.infer<typeof personRefSchema>;

export const missionTagSchema = z.enum(["DELIVERY", "IMPERSONATE", "OTHER"]);
export type MissionTag = z.infer<typeof missionTagSchema>;
export const missionStatusSchema = z.enum(["OPEN", "ACCEPTED", "SUBMITTED", "CONFIRMED", "CANCELLED"]);
export type MissionStatusName = z.infer<typeof missionStatusSchema>;

const bodySchema = z.string().trim().min(1, "กรุณาเขียนข้อความ").max(2000, "ยาวเกิน 2000 ตัวอักษร");

// POST /api/pools/:poolId/posts
export const createPostSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("NORMAL"), body: bodySchema, imageUrl: z.string().max(500).nullable().optional() }),
  z.object({
    kind: z.literal("MISSION"),
    body: bodySchema,
    imageUrl: z.string().max(500).nullable().optional(),
    mission: z.object({
      title: z.string().trim().min(1, "กรุณาตั้งชื่อภารกิจ").max(80, "ชื่อภารกิจยาวเกิน 80 ตัวอักษร"),
      tag: missionTagSchema.default("OTHER"),
    }),
  }),
]);
export type CreatePostInput = z.infer<typeof createPostSchema>;

// GET /api/pools/:poolId/posts?cursor=<postId>&limit=20
export const feedQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type FeedQuery = z.infer<typeof feedQuerySchema>;

export const postViewSchema = z.object({
  id: z.number().int(),
  kind: z.enum(["NORMAL", "MISSION"]),
  body: z.string(),
  imageUrl: z.string().nullable().optional(), // เห็นได้เท่ากับ body
  createdAt: isoDateSchema,
  author: personRefSchema.extend({ isMe: z.boolean() }),
  // มีเฉพาะโพสต์ภารกิจ (และคนที่เห็นได้ = พี่เท่านั้น)
  mission: z
    .object({ id: z.number().int(), title: z.string(), tag: missionTagSchema, status: missionStatusSchema })
    .nullable(),
  likes: z.number().int(), // จำนวนไลก์ทั้งหมด
  likedByMe: z.boolean(), // ฉันกดไลก์โพสต์นี้อยู่ไหม
});
export type PostView = z.infer<typeof postViewSchema>;

export const karmaResultSchema = z.object({
  awarded: z.boolean(),
  points: z.number().int(),
  reason: z.string().optional(), // WHISPER | PHASE | ROLE | CAP | DUPLICATE | PAIR_LIMIT | NOT_MEMBER
});
export type KarmaResult = z.infer<typeof karmaResultSchema>;

export const createPostResponseSchema = z.object({ post: postViewSchema, karma: karmaResultSchema });
export type CreatePostResponse = z.infer<typeof createPostResponseSchema>;

export const feedResponseSchema = z.object({
  posts: z.array(postViewSchema), // ใหม่ → เก่า
  nextCursor: z.number().int().nullable(), // ส่งกลับเป็น ?cursor= เพื่อโหลดหน้าถัดไป (null = หมดแล้ว)
});
export type FeedResponse = z.infer<typeof feedResponseSchema>;

// POST | DELETE /api/posts/:postId/like — กดซ้ำได้ผลเหมือนเดิม (idempotent) ไม่ได้แต้ม
export const likeResponseSchema = z.object({ likes: z.number().int() });
export type LikeResponse = z.infer<typeof likeResponseSchema>;
