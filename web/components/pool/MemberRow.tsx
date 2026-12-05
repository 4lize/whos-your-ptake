"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import type { MemberView } from "@/lib/contracts/pools";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";
import { avatarPicOf, photoOf } from "@/lib/client/images";

export const fullName = (m: { realName: string; nickname: string }) => `${m.realName} (${m.nickname})`;

/**
 * One member; avatar and name open their profile. The alias (avatarName) appears only when the
 * server sent it; we never work out on our own who may see it.
 */
export function MemberRow({ member, trailing }: { member: MemberView; trailing?: ReactNode }) {
  const { poolId } = useShell();
  const person = (
    <>
      {member.avatarName ? (
        <StackedAvatar size={44} back={{ name: member.nickname, avatarKey: member.photoKey, url: photoOf(member) }} front={{ name: member.avatarName, avatarKey: member.avatarKey, url: avatarPicOf(member) }} />
      ) : (
        <Avatar name={member.nickname} avatarKey={member.photoKey} url={photoOf(member)} />
      )}
      <span className="block min-w-0 flex-1 leading-snug">
        <span className="block font-semibold">
          {fullName(member)}
          {member.isMe ? <span className="text-link"> · {t.house.you}</span> : null}
        </span>
        {member.avatarName ? <span className="block text-sm text-muted">{t.house.alias}: {member.avatarName}</span> : null}
      </span>
    </>
  );
  return (
    <div className="flex items-center gap-3 py-2">
      {poolId ? (
        <Link
          href={`/pools/${poolId}/members/${member.id}`}
          title={t.profile.view(member.nickname)}
          className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-control px-2 py-1 hover:bg-tint"
        >
          {person}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-center gap-3">{person}</div>
      )}
      {trailing}
    </div>
  );
}
