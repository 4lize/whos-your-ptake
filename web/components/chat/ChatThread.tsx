"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GrantListResponse } from "@/lib/contracts/grants";
import type { MemberView } from "@/lib/contracts/pools";
import type { RoomResponse, RoomView } from "@/lib/contracts/rooms";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { avatarCopy } from "@/lib/client/copy-avatar";
import { fmtDateTime } from "@/lib/client/format";
import type { CounterpartExtras } from "@/lib/client/members";
import { useMessages } from "@/lib/client/useMessages";
import { useShell } from "@/lib/client/pool";
import { useResource } from "@/lib/client/useResource";
import { AvatarBadge } from "./AvatarBadge";
import { Composer } from "./Composer";
import { useDirectExtras, type ThreadEvent } from "./DirectExtras";
import { MessageBubble } from "./MessageBubble";
import { senderFace } from "./names";
import { photoOf } from "@/lib/client/images";

/**
 * Right card of the chat page. Pair rooms (frames 005/007) have no header, only the messages and the box;
 * real-name rooms (frames 008/009) show the other person's face + real name on top. Avatar rooms always
 * have a header: the น้อง sees the avatar, the พี่ sees which avatar they use. While someone is
 * impersonating, a slim line says so (#19) with a way to the chat where it is managed.
 */
export function ChatThread({ poolId, roomId, myRole }: { poolId: number; roomId: number; myRole: MemberView["role"] }) {
  const header = useResource<RoomResponse>(`/api/rooms/${roomId}`, 15000);
  const { messages, error, add, refresh } = useMessages(roomId);
  const room = header.data?.room;
  const list = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  const other = room?.counterpart.as === "MEMBER" ? room.counterpart : null;
  const seniorsTalk = room?.type === "DIRECT" && myRole === "SENIOR" && room.counterpartRole === "SENIOR";
  const extras = useDirectExtras(poolId, seniorsTalk && other ? other.memberId : null);
  // The bag needs both sides to be able to act on a mission; the history above stays either way.
  const theirRights = (other as CounterpartExtras | null)?.effectiveRole ?? "SENIOR";
  const bag = seniorsTalk && theirRights === "SENIOR";
  const reloadAll = async () => {
    await Promise.all([extras.reload(), refresh()]);
  };

  // Follow new messages only if the reader is already at the bottom.
  useEffect(() => {
    const el = list.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, room, extras.events.length]);

  if (header.error?.status === 404 || error?.status === 404) {
    return (
      <div className="p-6">
        <ErrorBanner>{t.chat.gone}</ErrorBanner>
      </div>
    );
  }
  if (!room) {
    return <div className="p-6">{header.error ? <ErrorBanner>{header.error.message}</ErrorBanner> : <Spinner label={t.common.loading} />}</div>;
  }

  const face = senderFace(room.counterpart);
  const back = (
    <Link href={`/pools/${poolId}/rooms`} className="rounded-full px-2 py-1 text-link hover:bg-tint md:hidden">
      {t.common.back}
    </Link>
  );

  // Messages and the พี่↔พี่ events, oldest first.
  const rows: { key: string; at: string; node: ReactNode }[] = [
    ...(messages ?? []).map((m) => ({
      key: `m${m.id}`,
      at: m.createdAt,
      node: <MessageBubble message={m} mySeat={room.mySeat} onChanged={reloadAll} />,
    })),
    ...extras.events.map((e) => ({ key: e.key, at: e.at, node: <EventRow event={e} room={room} /> })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* เจ้าของ 2026-12-06: ห้องไหนที่ฉันพูดในนามอวตาร ต้องบอกเสมอ รวมห้องคู่ของฉันเอง (และห้องที่สวมรอยเพื่อน) */}
      {room.type === "AVATAR" || (room.type === "PAIR" && room.mySeat !== "JUNIOR") ? (
        <AvatarHeader room={room} back={back} />
      ) : room.type === "DIRECT" && other ? (
        <header className="flex items-center gap-4 px-[10px] pt-[10px]">
          {back}
          <Avatar name={other.nickname} avatarKey={other.photoKey} url={photoOf(other)} size={50} />
          <h2 className="truncate font-bold">{other.realName}</h2>
        </header>
      ) : (
        <header className="flex items-center gap-3 px-4 pt-3 md:hidden">
          {back}
          <Avatar {...face} size={36} />
          <h2 className="truncate font-bold">{face.name}</h2>
        </header>
      )}
      <Banners poolId={poolId} room={room} />

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        // `relative` keeps the bubbles' screen-reader labels (position:absolute) inside this scroller;
        // without it they stretched the whole page below the screen and the box moved after sending.
        className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-[38px] py-[60px]"
      >
        {messages === null ? <Spinner label={t.common.loading} /> : null}
        {messages?.length === 0 && rows.length === 0 ? <p className="m-auto text-muted">{t.chat.emptyThread}</p> : null}
        <ol className="mt-auto flex flex-col gap-5" aria-live="polite">
          {rows.map((r) => (
            <li key={r.key}>{r.node}</li>
          ))}
        </ol>
      </div>

      {error && error.status !== 404 ? <div className="px-3 pb-2"><ErrorBanner>{error.message}</ErrorBanner></div> : null}
      {extras.error ? <div className="px-3 pb-2"><ErrorBanner>{extras.error.message}</ErrorBanner></div> : null}
      {room.canSend ? (
        <Composer
          roomId={roomId}
          extra={
            room.canWhisper
              ? { kind: "whisper", forSenior: room.mySeat === "SENIOR" }
              : bag
                ? { kind: "tasks", tasks: extras.tasks, onChanged: reloadAll }
                : { kind: "none" }
          }
          onSent={(m) => {
            stickToBottom.current = true;
            add([m]);
          }}
        />
      ) : (
        <p className="border-t border-line bg-page px-4 py-3 text-center font-medium text-muted">{room.type === "AVATAR" ? avatarLocked(room) : room.closed ? t.chat.closed : room.type === "DIRECT" ? t.chat.directLocked : t.chat.cannotSend}</p>
      )}
    </div>
  );
}

/**
 * Top of every room where a พี่ speaks as an avatar: AVATAR rooms, and also my own pair room and a room I
 * wear someone in (owner 2026-12-06: always say it, even with my own น้อง). Shows only what the server
 * sent: for the น้อง (AVATAR rooms only) that is the avatar, never a link to a profile; the พี่ sees the
 * น้อง and a reminder of which avatar they are speaking as (room.avatar = the avatar of the room's พี่).
 */
function AvatarHeader({ room, back }: { room: RoomView; back: ReactNode }) {
  const { current } = useShell();
  const revealed = current.data?.pool.phase === "REVEALED";
  const face = senderFace(room.counterpart);
  const junior = room.mySeat === "JUNIOR";
  return (
    <header className="flex items-center gap-4 border-b border-line px-[10px] py-[10px]">
      {back}
      <Avatar {...face} size={50} />
      <div className="min-w-0 leading-snug">
        <h2 className="flex flex-wrap items-center gap-2 font-bold">
          <span className="break-words">{junior ? face.name : avatarCopy.seniorHeader(room.avatar.avatarName ?? t.chat.anonymousSenior, face.name)}</span>
          <AvatarBadge />
        </h2>
        <p className="text-sm text-muted">{junior ? avatarCopy.juniorSecret : revealed ? avatarCopy.seniorRevealed : avatarCopy.seniorSecret}</p>
      </div>
    </header>
  );
}

function avatarLocked(room: RoomView) {
  if (room.blocked !== "NOW_PAIRED") return avatarCopy.readOnly;
  return room.mySeat === "JUNIOR" ? avatarCopy.nowPairedJunior : avatarCopy.nowPairedSenior;
}

/** An event from the พี่↔พี่ timeline, on my side (right) or theirs (left), with the speaker's face. */
function EventRow({ event, room }: { event: ThreadEvent; room: RoomView }) {
  if (event.side === "center") return <div className="flex justify-center">{event.node}</div>;
  const mine = event.side === "mine";
  const face = mine ? null : senderFace(room.counterpart);
  return (
    <div className={`flex items-end gap-4 ${mine ? "flex-row-reverse" : ""}`}>
      {face ? <Avatar {...face} size={36} /> : <span className="size-9 shrink-0" aria-hidden="true" />}
      {event.node}
    </div>
  );
}

/** Slim lines on top of a pair room: who is impersonating, until when; the reveal for the น้อง. */
function Banners({ poolId, room }: { poolId: number; room: RoomView }) {
  const line = "flex flex-wrap items-center justify-between gap-2 border-b border-mask-line bg-mask-bg px-[38px] py-2 font-semibold text-mask-fg";
  if (room.mySeat === "IMPERSONATOR") {
    return (
      <div className={line}>
        <span>
          {t.chat.youImpersonate(room.avatar.avatarName ?? t.chat.anonymousSenior)}
          {room.grant ? <span className="block text-sm font-medium">{t.chat.grantUntil(fmtDateTime(room.grant.expiresAt))}</span> : null}
        </span>
        {room.grant ? <TalkToGranter poolId={poolId} grantId={room.grant.id} /> : null}
      </div>
    );
  }
  if (room.mySeat === "SENIOR" && room.grant?.impersonator) {
    const who = room.grant.impersonator;
    return (
      <div className={line}>
        <span>{t.chat.someoneWearsMe(who.realName, fmtDateTime(room.grant.expiresAt))}</span>
        <TalkButton poolId={poolId} memberId={who.memberId} name={who.nickname} />
      </div>
    );
  }
  if (room.revealedSenior) {
    return <p className="border-b border-line bg-tint px-[38px] py-2 font-semibold text-link">{t.chat.seniorIs(room.revealedSenior.realName)}</p>;
  }
  return null;
}

/** Opens (or finds) my real-name chat with another พี่, where the grant is managed (frames 008/009). */
function TalkButton({ poolId, memberId, name }: { poolId: number; memberId: number; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<RoomResponse>(`/api/pools/${poolId}/dm`, { method: "POST", body: { targetMemberId: memberId } });
      router.push(`/pools/${poolId}/rooms/${res.room.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }
  return (
    <span className="flex flex-col items-end">
      <button type="button" disabled={busy} onClick={go} className="rounded-full px-3 py-1 text-link underline hover:bg-surface disabled:opacity-60">
        {t.chat.talkAbout(name)}
      </button>
      {error ? <span className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}

function TalkToGranter({ poolId, grantId }: { poolId: number; grantId: number }) {
  const grants = useResource<GrantListResponse>(`/api/pools/${poolId}/grants?as=impersonator`);
  const senior = grants.data?.grants.find((g) => g.id === grantId)?.senior;
  return senior ? <TalkButton poolId={poolId} memberId={senior.memberId} name={senior.nickname} /> : null;
}
