// กฎสิทธิ์สวมรอย — ฟังก์ชันล้วน (spec 5.2) · ไม่มี job ลบสิทธิ์ ตรวจเวลาทุกครั้งที่อ่าน/ส่ง
import { isRevealed, type PoolTimes } from "./time";

export const GRANT_DURATION_MS = 24 * 3_600_000; // สิทธิ์อยู่ได้ 24 ชม. นับจากตอนพี่เจ้าของอนุญาต
export const PENDING_TTL_MS = 48 * 3_600_000; // คำขอที่ไม่มีคนตอบ หมดอายุเอง 48 ชม.

export type GrantComputedStatus =
  | "PENDING"
  | "ACTIVE"
  | "EXPIRED"
  | "ENDED_BY_REVEAL"
  | "DECLINED"
  | "ENDED";

/** เวลาหมดสิทธิ์ = acceptedAt + 24 ชม. */
export function grantExpiresAt(acceptedAt: Date): Date {
  return new Date(acceptedAt.getTime() + GRANT_DURATION_MS);
}

/** ใช้งานได้จริงตอนนี้ไหม: ACTIVE + ยังไม่ครบเวลา + ยังไม่เฉลย (ครบพอดี = หมด) */
export function isGrantActive(
  grant: { status: string; expiresAt: Date | null },
  pool: PoolTimes,
  now: Date,
): boolean {
  return (
    grant.status === "ACTIVE" &&
    grant.expiresAt != null &&
    now.getTime() < grant.expiresAt.getTime() &&
    !isRevealed(pool, now)
  );
}

/** คำขอ PENDING ค้างครบ 48 ชม. แล้วหรือยัง */
export function isPendingExpired(grant: { status: string; requestedAt: Date }, now: Date): boolean {
  return grant.status === "PENDING" && now.getTime() >= grant.requestedAt.getTime() + PENDING_TTL_MS;
}

/** สถานะที่คำนวณแล้ว ใช้แสดงใน GET /grants (สถานะในฐานข้อมูลอาจยังเป็น ACTIVE ทั้งที่หมดแล้ว) */
export function grantComputedStatus(
  grant: { status: string; requestedAt: Date; expiresAt: Date | null },
  pool: PoolTimes,
  now: Date,
): GrantComputedStatus {
  switch (grant.status) {
    case "PENDING":
      if (isRevealed(pool, now)) return "ENDED_BY_REVEAL";
      return isPendingExpired(grant, now) ? "EXPIRED" : "PENDING";
    case "ACTIVE":
      if (isRevealed(pool, now)) return "ENDED_BY_REVEAL";
      return isGrantActive(grant, pool, now) ? "ACTIVE" : "EXPIRED";
    case "DECLINED":
      return "DECLINED";
    default:
      return "ENDED";
  }
}
