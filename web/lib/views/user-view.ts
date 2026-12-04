import type { UserView } from "@/lib/contracts/auth";

// เลือก field เอง — ห้ามส่งทั้งแถว User ออกไป (กัน passwordHash หลุด)
export const userViewSelect = {
  id: true,
  email: true,
  realName: true,
  nickname: true,
  photoKey: true,
  contact1: true,
  contact2: true,
  createdAt: true,
} as const;

type UserRow = {
  id: number;
  email: string;
  realName: string;
  nickname: string;
  photoKey: string | null;
  contact1: string | null;
  contact2: string | null;
  createdAt: Date;
};

export function toUserView(u: UserRow): UserView {
  return {
    id: u.id,
    email: u.email,
    realName: u.realName,
    nickname: u.nickname,
    photoKey: u.photoKey,
    contact1: u.contact1,
    contact2: u.contact2,
    createdAt: u.createdAt.toISOString(),
  };
}
