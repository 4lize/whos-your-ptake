import type { MessageView, RoomView } from "@/lib/contracts/rooms";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { MissionCardBubble } from "./DirectExtras";
import { senderFace } from "./names";
import { photoOf } from "@/lib/client/images";

/**
 * One chat line: a face on each side (frames 007–009), the bubble, the time. Every mark here is drawn only
 * from fields the server chose to send (`isWhisper`, `impersonatedBy`, `realSender`); the client never
 * guesses who typed. A face with a small second circle = an alias and the real person behind it (frame 007).
 */
export function MessageBubble({ message: m, mySeat, onChanged }: { message: MessageView; mySeat: RoomView["mySeat"]; onChanged: () => Promise<void> }) {
  const mySide = mySeat === "JUNIOR" ? "JUNIOR" : "SENIOR";
  const right = m.side === mySide;
  const masked = Boolean(m.impersonatedBy);
  const face = senderFace(m.sender);
  const behind = m.realSender ?? m.impersonatedBy;
  const picture = behind ? (
    <StackedAvatar back={face} front={{ name: behind.nickname, avatarKey: behind.photoKey, url: photoOf(behind) }} size={36} />
  ) : (
    <Avatar {...face} size={36} />
  );

  const style = m.isWhisper
    ? "border-2 border-dashed border-whisper-line bg-whisper-bg text-whisper-fg"
    : masked
      ? "border border-mask-line bg-mask-bg text-ink"
      : right
        ? "bg-brand text-white"
        : "bg-bubble text-ink";

  const notes: string[] = [];
  if (m.isWhisper) notes.push(t.chat.whisper);
  if (m.impersonatedBy) {
    notes.push(m.isMine && mySeat === "IMPERSONATOR" ? t.chat.typedByMeAsMask : t.chat.impersonatedBy(m.impersonatedBy.realName));
  } else if (mySeat === "IMPERSONATOR" && m.side === "SENIOR" && !m.isMine) {
    notes.push(t.chat.typedBySenior);
  }
  // "สวมรอยโดย X" already names the person; don't say it twice.
  if (m.realSender && m.realSender.memberId !== m.impersonatedBy?.memberId) notes.push(t.chat.realSender(m.realSender.realName));

  return (
    <div className={`flex items-end gap-4 ${right ? "flex-row-reverse" : ""}`}>
      {picture}
      <div className={`flex min-w-0 max-w-[min(75%,34rem)] flex-col ${right ? "items-end" : "items-start"}`}>
        {notes.length > 0 ? (
          <span className={`px-1 text-sm font-semibold ${masked ? "text-mask-fg" : "text-whisper-fg"}`}>{notes.join(" · ")}</span>
        ) : null}
        {m.kind === "MISSION_CARD" && m.card ? (
          <MissionCardBubble card={m.card} isMine={m.isMine} onChanged={onChanged} />
        ) : (
          <p className={`whitespace-pre-wrap break-words rounded-[20px] px-6 py-3 ${style}`}>
            <span className="sr-only">{face.name}: </span>
            {m.body}
          </p>
        )}
        <time dateTime={m.createdAt} className="px-1 text-xs text-muted">
          {fmtWhen(m.createdAt)}
        </time>
      </div>
    </div>
  );
}
