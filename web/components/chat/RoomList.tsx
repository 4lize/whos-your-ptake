"use client";

import Link from "next/link";
import type { RoomListItem, RoomListResponse } from "@/lib/contracts/rooms";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { useResource } from "@/lib/client/useResource";
import { roomTitle, senderFace } from "./names";

const groups = [
  { seat: "JUNIOR", title: t.chat.mySenior },
  { seat: "SENIOR", title: t.chat.myJuniors },
  { seat: "IMPERSONATOR", title: t.chat.impersonating },
] as const;

/** Left column of the chat page. Re-asks every 15 s (spec §6.4). */
export function RoomList({ poolId, activeId }: { poolId: number; activeId: number | null }) {
  const rooms = useResource<RoomListResponse>(`/api/pools/${poolId}/rooms`, 15000);
  const list = rooms.data?.rooms;

  return (
    <nav aria-label={t.chat.rooms} className="flex flex-col gap-3 p-3">
      <h1 className="px-2 text-[22px] font-bold">{t.chat.title}</h1>
      {rooms.error ? <ErrorBanner>{rooms.error.message}</ErrorBanner> : null}
      {rooms.loading ? <Spinner label={t.common.loading} /> : null}
      {list?.length === 0 ? <EmptyState title={t.chat.noRooms}>{t.chat.noRoomsBody}</EmptyState> : null}
      {groups.map(({ seat, title }) => {
        const mine = list?.filter((r) => r.mySeat === seat) ?? [];
        if (mine.length === 0) return null;
        return (
          <section key={seat}>
            <h2 className="px-2 text-sm font-semibold text-link">{title}</h2>
            <ul className="mt-1">
              {mine.map((room) => (
                <li key={room.id}>
                  <RoomLink poolId={poolId} room={room} active={room.id === activeId} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </nav>
  );
}

function RoomLink({ poolId, room, active }: { poolId: number; room: RoomListItem; active: boolean }) {
  const face = senderFace(room.counterpart);
  const mask = { name: room.avatar.avatarName ?? t.chat.anonymousSenior, avatarKey: room.avatar.avatarKey };
  return (
    <Link
      href={`/pools/${poolId}/chat/${room.id}`}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-control px-2 py-2.5 hover:bg-tint ${active ? "bg-tint" : ""}`}
    >
      {room.mySeat === "IMPERSONATOR" ? <StackedAvatar back={face} front={mask} /> : <Avatar {...face} size={48} />}
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block truncate font-semibold">{roomTitle(room)}</span>
        <span className="block truncate text-sm text-muted">
          {room.mySeat === "IMPERSONATOR"
            ? `${t.nav.impersonate}: ${mask.name}`
            : room.lastMessage
              ? `${room.lastMessage.isWhisper ? `${t.chat.whisper}: ` : ""}${room.lastMessage.body}`
              : t.chat.noMessage}
        </span>
      </span>
      {room.lastMessage ? <span className="self-start text-sm text-muted">{fmtWhen(room.lastMessage.createdAt)}</span> : null}
    </Link>
  );
}
