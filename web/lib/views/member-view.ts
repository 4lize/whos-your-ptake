import type { MemberView } from "@/lib/contracts/pools";

// ใครเห็นอวตาร (ชื่อ+รูป) ของพี่คนอื่นได้ — spec §3
//   พี่ ✅ · น้อง/ผู้ชม/ผู้ดูแล(ที่ไม่ใช่พี่) ❌ ก่อนวันเฉลย ✅ หลังเฉลย · ตัวเองเห็นของตัวเองเสมอ
// ตัดสินที่นี่ที่เดียว (ชั้น view) ไม่ใช่ซ่อนในหน้าเว็บ
export function canSeeAvatarOf(
  viewer: { id: number; role: string },
  target: { id: number },
  revealed: boolean,
): boolean {
  return viewer.id === target.id || viewer.role === "SENIOR" || revealed;
}

// field ที่ดึงจากฐานข้อมูล (เลือกเอง ไม่ select ทั้งแถว User)
export const memberRowSelect = {
  id: true,
  role: true,
  isAdmin: true,
  avatarName: true,
  avatarKey: true,
  user: { select: { realName: true, nickname: true, photoKey: true } },
} as const;

export type MemberRow = {
  id: number;
  role: MemberView["role"];
  isAdmin: boolean;
  avatarName: string | null;
  avatarKey: string | null;
  user: { realName: string; nickname: string; photoKey: string | null };
};

export function toMemberView(
  row: MemberRow,
  viewer: { id: number; role: string },
  revealed: boolean,
): MemberView {
  // อวตารเป็นของพี่เทคเท่านั้น
  const showAvatar = row.role === "SENIOR" && canSeeAvatarOf(viewer, row, revealed);
  return {
    id: row.id,
    role: row.role,
    isAdmin: row.isAdmin,
    isMe: row.id === viewer.id,
    realName: row.user.realName,
    nickname: row.user.nickname,
    photoKey: row.user.photoKey,
    avatarName: showAvatar ? row.avatarName : null,
    avatarKey: showAvatar ? row.avatarKey : null,
  };
}
