import { z } from "zod";

// สัญญา API (spec §6): schema ของ request/response + type ที่ infer ออกมา
// ห้อง backend เขียนไฟล์ตาม endpoint ที่ตัวเองดูแล, frontend-1 import ไปใช้ (ห้ามแก้เอง — ขอผ่านบอร์ด)
// ไฟล์นี้: รูปแบบกลางที่ทุก endpoint ใช้ร่วม

// error ทุกตัว: { error: { code, message, details? } }
export const errorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ErrorBody = z.infer<typeof errorBodySchema>;

// เวลาใน JSON = ISO UTC string เสมอ (หน้าเว็บแปลงเป็นเวลาไทยเอง)
export const isoDateSchema = z.string().datetime();

export const memberRoleSchema = z.enum(["SENIOR", "JUNIOR", "OBSERVER"]);
export type MemberRole = z.infer<typeof memberRoleSchema>;

export const poolPhaseSchema = z.enum(["UPCOMING", "RUNNING", "REVEALED"]);
export type PoolPhase = z.infer<typeof poolPhaseSchema>;
