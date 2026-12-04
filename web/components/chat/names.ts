import type { ChatSender, RoomView } from "@/lib/contracts/rooms";
import { t } from "@/lib/client/copy";

/** Name + picture of whoever the server says is speaking (an alias, or a real member). */
export function senderFace(sender: ChatSender) {
  if (sender.as === "AVATAR") return { name: sender.avatarName ?? t.chat.anonymousSenior, avatarKey: sender.avatarKey };
  return { name: sender.nickname, avatarKey: sender.photoKey };
}

export function roomTitle(room: RoomView) {
  return senderFace(room.counterpart).name;
}
