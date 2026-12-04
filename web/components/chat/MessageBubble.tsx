import type { MessageView, RoomView } from "@/lib/contracts/rooms";
import { Avatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { senderFace } from "./names";

/**
 * One chat line. Every mark here is drawn only from fields the server chose to send
 * (`isWhisper`, `impersonatedBy`, `realSender`); the client never guesses who typed.
 */
export function MessageBubble({ message: m, mySeat }: { message: MessageView; mySeat: RoomView["mySeat"] }) {
  const mySide = mySeat === "JUNIOR" ? "JUNIOR" : "SENIOR";
  const right = m.side === mySide;
  const masked = Boolean(m.impersonatedBy);
  const face = senderFace(m.sender);

  const style = m.isWhisper
    ? "border border-dashed border-whisper-line bg-whisper-bg text-whisper-fg"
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
    <li className={`flex items-end gap-2 ${right ? "flex-row-reverse" : ""}`}>
      {!right ? <Avatar {...face} size={36} /> : null}
      <div className={`flex min-w-0 max-w-[min(75%,34rem)] flex-col ${right ? "items-end" : "items-start"}`}>
        {notes.length > 0 ? (
          <span className={`px-1 text-sm font-semibold ${masked ? "text-mask-fg" : "text-whisper-fg"}`}>{notes.join(" · ")}</span>
        ) : null}
        <p className={`whitespace-pre-wrap break-words rounded-card px-4 py-2 ${style}`}>
          <span className="sr-only">{face.name}: </span>
          {m.body}
        </p>
        <time dateTime={m.createdAt} className="px-1 text-sm text-muted">
          {fmtWhen(m.createdAt)}
        </time>
      </div>
    </li>
  );
}
