"use client";

import { useParams } from "next/navigation";
import type { MemberProfileResponse, PoolDetailResponse } from "@/lib/contracts/pools";
import { PoolGate } from "@/components/pool/PoolGate";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { LinkButton } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

export default function MemberPage() {
  const { mid } = useParams<{ mid: string }>();
  return <PoolGate>{(detail, poolId) => <Profile detail={detail} poolId={poolId} memberId={mid} />}</PoolGate>;
}

/**
 * One member's real profile and score. The server decides what is hidden (a junior sees a พี่'s
 * score only after reveal, and the alias only if allowed); we draw exactly what arrives.
 */
function Profile({ detail, poolId, memberId }: { detail: PoolDetailResponse; poolId: number; memberId: string }) {
  const profile = useResource<MemberProfileResponse>(`/api/pools/${poolId}/members/${encodeURIComponent(memberId)}`);
  const back = (
    <div>
      <LinkButton href={`/pools/${poolId}/info`} variant="secondary">{t.profile.backToMembers}</LinkButton>
    </div>
  );

  if (!profile.data) {
    return (
      <>
        <Card>
          {profile.error ? <ErrorBanner>{profile.error.message}</ErrorBanner> : <Spinner label={t.common.loading} />}
        </Card>
        {back}
      </>
    );
  }

  const { member, score, hidden } = profile.data;
  const contacts = [member.contact1, member.contact2].filter((c): c is string => Boolean(c));

  return (
    <>
      <Card as="article">
        <div className="flex flex-wrap items-center gap-4">
          {member.avatarName ? (
            <StackedAvatar size={88} back={{ name: member.nickname, avatarKey: member.photoKey }} front={{ name: member.avatarName, avatarKey: member.avatarKey }} />
          ) : (
            <Avatar name={member.nickname} avatarKey={member.photoKey} size={88} />
          )}
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-[28px] font-bold leading-tight">{fullName(member)}</h1>
            {member.avatarName ? <p className="text-muted">{t.house.alias}: {member.avatarName}</p> : null}
            <p className="mt-2 flex flex-wrap gap-2">
              <Chip tone="brand">{t.role[member.role]}</Chip>
              {member.isAdmin ? <Chip tone="tag">{t.role.admin}</Chip> : null}
              {member.isMe ? <Chip>{t.house.you}</Chip> : null}
            </p>
          </div>
        </div>

        <h2 className="mt-6 text-lg font-semibold">{t.profile.contacts}</h2>
        {contacts.length === 0 ? <p className="text-muted">{t.profile.noContact}</p> : null}
        <ul>
          {contacts.map((c, i) => (
            <li key={i} className="break-words">{c}</li>
          ))}
        </ul>

        <div className="mt-6 border-t border-line pt-5 text-center">
          <h2 className="text-lg font-semibold">{t.profile.score}</h2>
          {member.role === "OBSERVER" ? (
            <p className="mt-1 text-muted">{t.karma.observer}</p>
          ) : hidden || score === null ? (
            <>
              <p className="text-6xl font-bold" aria-label={t.profile.scoreHiddenLabel}>??</p>
              <p className="mt-1 text-muted">{t.profile.scoreHidden}</p>
            </>
          ) : (
            <p className="text-6xl font-bold text-brand">{score}</p>
          )}
          {member.isMe ? (
            <div className="mt-4 flex justify-center">
              <LinkButton href="/profile" variant="secondary">{t.nav.editProfile}</LinkButton>
            </div>
          ) : null}
          {member.isMe && detail.member.role !== "OBSERVER" ? (
            <div className="mt-4 flex justify-center">
              <LinkButton href={`/pools/${poolId}/karma`} variant="secondary">{t.profile.myScore}</LinkButton>
            </div>
          ) : null}
        </div>
      </Card>
      {back}
    </>
  );
}
