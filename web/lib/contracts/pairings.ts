import { z } from "zod";
import { memberViewSchema } from "./pools";

// ---------- POST /api/pools/:poolId/pairings (จับ/ย้ายด้วยมือ) ----------
export const pairManuallySchema = z.object({
  seniorId: z.number().int().positive(), // PoolMember.id ของพี่
  juniorId: z.number().int().positive(), // PoolMember.id ของน้อง
});
export type PairManuallyInput = z.infer<typeof pairManuallySchema>;

// ---------- responses ----------
export const pairingViewSchema = z.object({
  id: z.number().int(),
  roomId: z.number().int().nullable(), // ห้องคู่ (PAIR)
  senior: memberViewSchema,
  junior: memberViewSchema,
});
export type PairingView = z.infer<typeof pairingViewSchema>;

// GET /api/pools/:poolId/pairings · POST .../pairings/random
export const pairingTableSchema = z.object({
  pairings: z.array(pairingViewSchema),
  unpairedSeniors: z.array(memberViewSchema), // พี่ที่ยังไม่มีน้อง
  unpairedJuniors: z.array(memberViewSchema), // น้องที่ยังไม่มีคู่ (รวมคนมาสาย)
});
export type PairingTable = z.infer<typeof pairingTableSchema>;

// POST .../pairings → 201
export const pairManuallyResponseSchema = z.object({ pairing: pairingViewSchema });
export type PairManuallyResponse = z.infer<typeof pairManuallyResponseSchema>;
