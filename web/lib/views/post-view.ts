import type { PersonRef, PostView } from "@/lib/contracts/posts";

// field ที่ดึงจากฐานข้อมูล — เลือกเองทีละช่อง ไม่ select ทั้งแถว User (กัน passwordHash/อีเมลหลุด)
export const personSelect = {
  id: true,
  user: { select: { realName: true, nickname: true, photoKey: true } },
} as const;

export type PersonRow = { id: number; user: { realName: string; nickname: string; photoKey: string | null } };

export function toPersonRef(p: PersonRow): PersonRef {
  return { memberId: p.id, realName: p.user.realName, nickname: p.user.nickname, photoKey: p.user.photoKey };
}

export const postSelect = {
  id: true,
  kind: true,
  body: true,
  createdAt: true,
  author: { select: personSelect },
  mission: { select: { id: true, title: true, tag: true, status: true } },
} as const;

export type PostRow = {
  id: number;
  kind: "NORMAL" | "MISSION";
  body: string;
  createdAt: Date;
  author: PersonRow;
  mission: { id: number; title: string; tag: PostView["mission"] extends infer M ? (M extends { tag: infer T } ? T : never) : never; status: NonNullable<PostView["mission"]>["status"] } | null;
};

export function toPostView(row: PostRow, viewerMemberId: number): PostView {
  return {
    id: row.id,
    kind: row.kind,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
    author: { ...toPersonRef(row.author), isMe: row.author.id === viewerMemberId },
    mission: row.mission,
  };
}
