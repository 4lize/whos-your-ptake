import type { ReactNode } from "react";
import type { MemberView } from "@/lib/contracts/pools";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";

export const fullName = (m: { realName: string; nickname: string }) => `${m.realName} (${m.nickname})`;

/**
 * One member. The alias (avatarName) appears only when the server sent it; we never work out
 * on our own who may see it.
 */
export function MemberRow({ member, trailing }: { member: MemberView; trailing?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2">
      {member.avatarName ? (
        <StackedAvatar size={44} back={{ name: member.nickname }} front={{ name: member.avatarName, avatarKey: member.avatarKey }} />
      ) : (
        <Avatar name={member.nickname} />
      )}
      <div className="min-w-0 flex-1 leading-snug">
        <p className="font-semibold">
          {fullName(member)}
          {member.isMe ? <span className="text-link"> · {t.house.you}</span> : null}
        </p>
        {member.avatarName ? <p className="text-sm text-muted">{t.house.alias}: {member.avatarName}</p> : null}
      </div>
      {trailing}
    </div>
  );
}
