"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { RoomResponse } from "@/lib/contracts/rooms";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { fmtDateTime } from "@/lib/client/format";
import { useMessages } from "@/lib/client/useMessages";
import { useResource } from "@/lib/client/useResource";
import { Composer } from "./Composer";
import { MessageBubble } from "./MessageBubble";
import { senderFace } from "./names";

export function ChatThread({ poolId, roomId }: { poolId: number; roomId: number }) {
  const header = useResource<RoomResponse>(`/api/rooms/${roomId}`, 15000);
  const { messages, error, add } = useMessages(roomId);
  const room = header.data?.room;
  const list = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // Follow new messages only if the reader is already at the bottom.
  useEffect(() => {
    const el = list.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, room]);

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
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <Link href={`/pools/${poolId}/chat`} className="rounded-full px-2 py-1 text-link hover:bg-tint md:hidden">
          {t.common.back}
        </Link>
        <Avatar {...face} />
        <div className="min-w-0 leading-snug">
          <h2 className="truncate text-lg font-bold">{face.name}</h2>
          {room.revealedSenior ? <p className="text-sm text-link">{t.chat.seniorIs(room.revealedSenior.realName)}</p> : null}
        </div>
      </header>
      {room.mySeat === "IMPERSONATOR" ? (
        <p className="border-b border-mask-line bg-mask-bg px-4 py-2 font-semibold text-mask-fg">
          {t.chat.youImpersonate(room.avatar.avatarName ?? t.chat.anonymousSenior)}
          {room.grant ? <span className="block text-sm font-medium">{t.chat.grantUntil(fmtDateTime(room.grant.expiresAt))}</span> : null}
        </p>
      ) : null}
      {room.mySeat === "SENIOR" && room.grant?.impersonator ? (
        <p className="flex flex-wrap items-center justify-between gap-2 border-b border-mask-line bg-mask-bg px-4 py-2 font-semibold text-mask-fg">
          <span>{t.chat.someoneWearsMe(room.grant.impersonator.realName, fmtDateTime(room.grant.expiresAt))}</span>
          <Link href={`/pools/${poolId}/impersonate`} className="rounded-full px-3 py-1 text-link underline hover:bg-surface">
            {t.chat.manageGrant}
          </Link>
        </p>
      ) : null}

      <div
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
        className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-3"
      >
        {messages === null ? <Spinner label={t.common.loading} /> : null}
        {messages?.length === 0 ? <p className="m-auto text-muted">{t.chat.emptyThread}</p> : null}
        <ol className="mt-auto flex flex-col gap-3" aria-live="polite">
          {messages?.map((m) => <MessageBubble key={m.id} message={m} mySeat={room.mySeat} />)}
        </ol>
      </div>

      {error && error.status !== 404 ? <div className="px-3 pb-2"><ErrorBanner>{error.message}</ErrorBanner></div> : null}
      {room.canSend ? (
        <Composer
          roomId={roomId}
          canWhisper={room.canWhisper}
          onSent={(m) => {
            stickToBottom.current = true;
            add([m]);
          }}
        />
      ) : (
        <p className="border-t border-line bg-page px-4 py-3 text-center font-medium text-muted">{room.closed ? t.chat.closed : t.chat.cannotSend}</p>
      )}
    </div>
  );
}
