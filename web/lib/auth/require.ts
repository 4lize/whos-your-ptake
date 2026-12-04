import { db } from "@/lib/db";
import { forbidden, notFound, unauthorized } from "@/lib/http";
import { readSession } from "@/lib/auth/session";
import { getUser } from "@/lib/services/auth";

/** ต้องล็อกอิน: อ่าน cookie → ตรวจ JWT → โหลดผู้ใช้ (ผู้ใช้ถูกลบ = 401) */
export async function requireUser(req: Request, now: Date = new Date()) {
  const userId = await readSession(req, now);
  if (!userId) throw unauthorized();
  const user = await getUser(db, userId);
  if (!user) throw unauthorized();
  return user;
}

/**
 * ต้องเป็นสมาชิก ACTIVE ของบ้านนี้ — ไม่ใช่สมาชิก = 404 (ไม่บอกว่าบ้านมีอยู่)
 * คืน member (บทบาท, isAdmin) + pool (ใช้ตัดสิน phase/isRevealed)
 */
export async function requireMember(userId: number, poolId: number) {
  const member = await db.poolMember.findUnique({
    where: { poolId_userId: { poolId, userId } },
    include: { pool: true },
  });
  if (!member || member.status !== "ACTIVE") throw notFound("ไม่พบบ้านนี้", "POOL_NOT_FOUND");
  const { pool, ...m } = member;
  return { member: m, pool };
}

/** ต้องเป็นผู้ดูแลบ้าน — สมาชิกที่ไม่ใช่ผู้ดูแล = 403 */
export async function requireAdmin(userId: number, poolId: number) {
  const ctx = await requireMember(userId, poolId);
  if (!ctx.member.isAdmin) throw forbidden("เฉพาะผู้ดูแลบ้านเท่านั้น", "ADMIN_ONLY");
  return ctx;
}
