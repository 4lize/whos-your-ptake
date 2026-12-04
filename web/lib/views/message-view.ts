import type { AvatarRef, MessageView } from "@/lib/contracts/rooms";
import { personSelect, toPersonRef, type PersonRow } from "@/lib/views/post-view";

// ซ่อนผู้ส่งจริงก่อนวันเฉลย (spec 5.3) — ตัดสินที่นี่ที่เดียว ทุก endpoint ที่ส่งข้อความออกต้องผ่านฟังก์ชันนี้
//   ฐานข้อมูลเก็บ senderId จริงเสมอ · view เลือกว่าผู้อ่านคนนี้ได้อะไร (ข้อมูลที่ห้ามเห็น "ไม่ถูกส่งออกเลย")

export type Seat = "SENIOR" | "JUNIOR" | "IMPERSONATOR"; // ที่นั่งของผู้อ่านในห้องคู่

export const messageSelect = {
  id: true,
  roomId: true,
  senderId: true,
  grantId: true,
  kind: true,
  isWhisper: true,
  body: true,
  createdAt: true,
  sender: { select: personSelect },
} as const;

export type MessageRow = {
  id: number;
  roomId: number;
  senderId: number;
  grantId: number | null;
  kind: "TEXT" | "MISSION_CARD";
  isWhisper: boolean;
  body: string;
  createdAt: Date;
  sender: PersonRow;
};

export type MessageContext = {
  seat: Seat;
  viewerId: number; // PoolMember.id ของผู้อ่าน
  juniorId: number; // น้องของห้องนี้
  avatar: AvatarRef; // อวตารของพี่เจ้าของห้อง
  revealed: boolean;
};

export function toMessageView(row: MessageRow, ctx: MessageContext): MessageView {
  const isMine = row.senderId === ctx.viewerId;
  const base = {
    id: row.id,
    roomId: row.roomId,
    kind: row.kind,
    body: row.body,
    isWhisper: row.isWhisper,
    createdAt: row.createdAt.toISOString(),
    isMine,
  };
  // ฝั่งน้อง = น้องพิมพ์เอง · นอกนั้นคือฝั่งพี่ (พี่เจ้าของ หรือคนสวมรอย)
  if (row.senderId === ctx.juniorId && row.grantId === null) {
    return { ...base, side: "JUNIOR", sender: { as: "MEMBER", ...toPersonRef(row.sender) } };
  }

  const view: MessageView = { ...base, side: "SENIOR", sender: { as: "AVATAR", ...ctx.avatar } };
  // ป้าย "สวมรอย": พี่เจ้าของเห็นเสมอ · คนสวมรอยเห็นเฉพาะข้อความของตัวเอง · น้องเห็นหลังเฉลย
  const mayKnow = ctx.seat === "SENIOR" || (ctx.seat === "IMPERSONATOR" && isMine) || ctx.revealed;
  if (row.grantId !== null && mayKnow) view.impersonatedBy = toPersonRef(row.sender);
  if (ctx.seat === "JUNIOR" && ctx.revealed) view.realSender = toPersonRef(row.sender);
  return view;
}

/** ห้องตัวจริง (DIRECT): ทุกคนเป็นตัวจริง ไม่มีซ่อน/สวมรอย · ของฉัน = ฝั่ง "SENIOR" (ขวา), ของอีกฝ่าย = "JUNIOR" (ดูคอมเมนต์ที่ contract) */
export function toDirectMessageView(row: MessageRow, viewerId: number): MessageView {
  const isMine = row.senderId === viewerId;
  return {
    id: row.id,
    roomId: row.roomId,
    kind: row.kind,
    body: row.body,
    isWhisper: false,
    createdAt: row.createdAt.toISOString(),
    isMine,
    side: isMine ? "SENIOR" : "JUNIOR",
    sender: { as: "MEMBER", ...toPersonRef(row.sender) },
  };
}
