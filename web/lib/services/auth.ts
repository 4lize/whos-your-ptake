import type { PrismaClient } from "@/lib/generated/prisma/client";
import { dummyHash, hashPassword, verifyPassword } from "@/lib/auth/password";
import type { ChangePasswordInput, LoginInput, RegisterInput, UpdateMeInput } from "@/lib/contracts/auth";
import { badRequest, conflict, forbidden, isPrismaError, unauthorized } from "@/lib/http";
import { toUserView, userViewSelect } from "@/lib/views/user-view";

export async function register(db: PrismaClient, input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);
  try {
    const user = await db.user.create({
      data: {
        email: input.email,
        passwordHash,
        realName: input.realName,
        nickname: input.nickname,
        contact1: input.contact1 || null,
        contact2: input.contact2 || null,
      },
      select: userViewSelect,
    });
    return toUserView(user);
  } catch (err) {
    // unique ของ email เป็นตัวตัดสินจริง (กันสมัครพร้อมกัน) ไม่ใช่การเช็กก่อน
    if (isPrismaError(err, "P2002")) throw conflict("อีเมลนี้ถูกใช้แล้ว", "EMAIL_TAKEN");
    throw err;
  }
}

const BAD_LOGIN = "อีเมลหรือรหัสผ่านไม่ถูกต้อง";

export async function login(db: PrismaClient, input: LoginInput) {
  const found = await db.user.findUnique({ where: { email: input.email } });
  // เทียบ hash เสมอแม้ไม่มีอีเมล → เวลาตอบใกล้เคียงกัน, ข้อความเดียวไม่บอกว่าผิดช่องไหน
  const ok = await verifyPassword(input.password, found?.passwordHash ?? dummyHash());
  if (!found || !ok) throw unauthorized(BAD_LOGIN, "BAD_CREDENTIALS");
  return toUserView(found);
}

export async function getUser(db: PrismaClient, userId: number) {
  const user = await db.user.findUnique({ where: { id: userId }, select: userViewSelect });
  return user ? toUserView(user) : null;
}

/** แก้โปรไฟล์ตัวเอง — undefined = Prisma ไม่แตะช่องนั้น · ช่องติดต่อว่างเก็บเป็น null แบบเดียวกับตอนสมัคร */
export async function updateMe(db: PrismaClient, userId: number, input: UpdateMeInput) {
  const blankToNull = (v: string | null | undefined) => (v === undefined ? undefined : v || null);
  const user = await db.user.update({
    where: { id: userId },
    data: {
      nickname: input.nickname,
      photoKey: input.photoKey,
      contact1: blankToNull(input.contact1),
      contact2: blankToNull(input.contact2),
    },
    select: userViewSelect,
  });
  return toUserView(user);
}

/**
 * เปลี่ยนรหัสผ่านของตัวเอง: ต้องรู้รหัสเดิม · อัปเดตด้วย where passwordHash = hash เดิม
 * → สองคำขอที่ถือรหัสเดิมเดียวกันพร้อมกัน ชนะได้คำขอเดียว (อีกอัน 409)
 * 🟡 session เป็น JWT ไม่มีตาราง จึงยกเลิก session เครื่องอื่นไม่ได้ (หมดเองใน 7 วัน)
 */
export async function changePassword(db: PrismaClient, userId: number, input: ChangePasswordInput) {
  const user = await db.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw forbidden("รหัสผ่านเดิมไม่ถูกต้อง", "WRONG_PASSWORD");
  }
  if (input.newPassword === input.currentPassword) {
    throw badRequest("รหัสผ่านใหม่ต้องไม่ซ้ำรหัสผ่านเดิม", "SAME_PASSWORD");
  }
  const passwordHash = await hashPassword(input.newPassword);
  const r = await db.user.updateMany({ where: { id: userId, passwordHash: user.passwordHash }, data: { passwordHash } });
  if (r.count !== 1) throw conflict("รหัสผ่านเพิ่งถูกเปลี่ยนไปแล้ว ลองใหม่อีกครั้ง", "PASSWORD_CHANGED");
}
