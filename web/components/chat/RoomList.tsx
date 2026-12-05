"use client";

import Link from "next/link";
import type { RoomListItem, RoomListResponse } from "@/lib/contracts/rooms";
import { MaskIcon } from "@/components/icons";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { avatarCopy } from "@/lib/client/copy-avatar";
import { useResource } from "@/lib/client/useResource";
import { roomTitle, senderFace } from "./names";
import { avatarPicOf, photoOf } from "@/lib/client/images";
import { AvatarBadge } from "./AvatarBadge";

type Props = { poolId: number; activeId: number | null; isSenior: boolean; canImpersonate: boolean; impersonateActive: boolean; emptyBody: string };

/**
 * Left column of the chat page (frames 005/007 น้อง, 058/060 พี่, 006 while asking to impersonate).
 * พี่ only: the "ขอปลอมตัว" entry on top, then a short divider. Then one heading over my pair rooms
 * (น้อง sees "พี่เทค", พี่ sees "น้องเทค", #17), then the rooms I wear someone in, then the real-name
 * DIRECT and AVATAR rooms under their own heading "แชทตัวจริง" (they are not my พี่/น้อง pair); an AVATAR
 * room carries a 🎭 badge. Rows are a face + a name; a second line only says who is impersonating, or which
 * avatar I use. Re-asks every 15 s.
 */
export function RoomList({ poolId, activeId, isSenior, canImpersonate, impersonateActive, emptyBody }: Props) {
  const rooms = useResource<RoomListResponse>(`/api/pools/${poolId}/rooms`, 15000);
  const list = rooms.data?.rooms;
  const pairs = list?.filter((r) => r.type === "PAIR" && r.mySeat !== "IMPERSONATOR") ?? [];
  const wearing = list?.filter((r) => r.mySeat === "IMPERSONATOR") ?? [];
  const direct = list?.filter((r) => r.type === "DIRECT" || r.type === "AVATAR") ?? [];

  return (
    <nav aria-label={t.chat.rooms} className="flex flex-col px-6 pb-6 pt-10">
      {canImpersonate ? (
        <>
          <Link
            href={`/pools/${poolId}/chat/impersonate`}
            aria-current={impersonateActive ? "page" : undefined}
            className={`flex items-center gap-6 rounded-2xl px-4 py-3 hover:bg-tint ${impersonateActive ? "bg-tint" : ""}`}
          >
            <MaskIcon size={58} />
            <span className="text-base font-bold">{t.imp.feature}</span>
          </Link>
          <hr className="mx-auto my-6 w-40 border-grey" />
        </>
      ) : null}

      {rooms.error ? <ErrorBanner>{rooms.error.message}</ErrorBanner> : null}
      {rooms.loading ? <Spinner label={t.common.loading} /> : null}
      {list?.length === 0 ? <EmptyState title={t.chat.noRooms}>{emptyBody}</EmptyState> : null}

      {pairs.length > 0 ? (
        <section aria-label={isSenior ? t.chat.myJuniors : t.chat.mySenior}>
          <h2 className="px-7 font-bold">{isSenior ? t.chat.headJunior : t.chat.headSenior}</h2>
          <ul className="flex flex-col gap-1">
            {pairs.map((room) => (
              <li key={room.id}>
                <RoomLink poolId={poolId} room={room} active={room.id === activeId} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {wearing.length > 0 ? (
        <ul className="mt-1 flex flex-col gap-1">
          {wearing.map((room) => (
            <li key={room.id}>
              <RoomLink poolId={poolId} room={room} active={room.id === activeId} />
            </li>
          ))}
        </ul>
      ) : null}
      {direct.length > 0 ? (
        <section aria-label={t.chat.headDirect} className="mt-4">
          <h2 className="px-7 font-bold">{t.chat.headDirect}</h2>
          <ul className="flex flex-col gap-1">
            {direct.map((room) => (
              <li key={room.id}>
                <RoomLink poolId={poolId} room={room} active={room.id === activeId} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </nav>
  );
}

function RoomLink({ poolId, room, active }: { poolId: number; room: RoomListItem; active: boolean }) {
  const face = senderFace(room.counterpart);
  const maskName = room.avatar.avatarName ?? t.chat.anonymousSenior;
  const wearer = room.mySeat === "SENIOR" ? room.grant?.impersonator : undefined;

  let picture = <Avatar {...face} size={50} />;
  let sub: string | null = null;
  if (room.mySeat === "IMPERSONATOR") {
    picture = <StackedAvatar back={face} front={{ name: maskName, avatarKey: room.avatar.avatarKey, url: avatarPicOf(room.avatar) }} size={50} />;
    sub = t.chat.iWearLine(maskName);
  } else if (wearer) {
    picture = <StackedAvatar back={face} front={{ name: wearer.nickname, avatarKey: wearer.photoKey, url: photoOf(wearer) }} size={50} />;
    sub = t.chat.wearsMeLine(wearer.nickname);
  } else if (room.type === "AVATAR" && room.mySeat === "SENIOR") {
    sub = avatarCopy.usingLine(maskName);
  }

  return (
    <Link
      href={`/pools/${poolId}/chat/${room.id}`}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-[66px] items-center gap-[18px] rounded-2xl px-3 py-2 hover:bg-tint ${active ? "bg-tint" : ""}`}
    >
      {picture}
      <span className="min-w-0 flex-1 leading-snug">
        <span className="flex items-center gap-2">
          <span className="truncate font-bold">{roomTitle(room)}</span>
          {room.type === "AVATAR" ? <AvatarBadge /> : null}
        </span>
        {sub ? <span className="block truncate text-xs text-muted">{sub}</span> : null}
      </span>
    </Link>
  );
}
