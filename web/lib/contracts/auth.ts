import { z } from "zod";
import { isoDateSchema } from "./common";

// ---------- POST /api/auth/register ----------
export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("อีเมลไม่ถูกต้อง")),
  // bcrypt อ่านแค่ 72 ไบต์แรก จึงจำกัด 72 ตัวอักษร
  password: z.string().min(8, "รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร").max(72, "รหัสผ่านยาวเกินไป"),
  realName: z.string().trim().min(1, "กรุณากรอกชื่อจริง").max(100),
  nickname: z.string().trim().min(1, "กรุณากรอกชื่อเล่น").max(50),
  contact1: z.string().trim().max(100).optional(),
  contact2: z.string().trim().max(100).optional(),
});
export type RegisterInput = z.infer<typeof registerSchema>;

// ---------- POST /api/auth/login ----------
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1),
  password: z.string().min(1),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- PATCH /api/auth/me (P1) ----------
export const updateMeSchema = z.object({
  nickname: z.string().trim().min(1).max(50).optional(),
  photoKey: z.string().trim().max(100).nullable().optional(),
  contact1: z.string().trim().max(100).nullable().optional(),
  contact2: z.string().trim().max(100).nullable().optional(),
});
export type UpdateMeInput = z.infer<typeof updateMeSchema>;

// ---------- response: `{ user }` (ไม่มี passwordHash เด็ดขาด) ----------
export const userViewSchema = z.object({
  id: z.number().int(),
  email: z.string(),
  realName: z.string(),
  nickname: z.string(),
  photoKey: z.string().nullable(),
  contact1: z.string().nullable(),
  contact2: z.string().nullable(),
  createdAt: isoDateSchema,
});
export type UserView = z.infer<typeof userViewSchema>;
export const authResponseSchema = z.object({ user: userViewSchema });
export type AuthResponse = z.infer<typeof authResponseSchema>;
