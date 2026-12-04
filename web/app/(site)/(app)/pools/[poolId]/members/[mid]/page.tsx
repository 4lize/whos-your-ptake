"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import type { MemberProfileResponse, PoolDetailResponse } from "@/lib/contracts/pools";
import type { RevealResult } from "@/lib/contracts/reveal";
import type { RoomResponse } from "@/lib/contracts/rooms";
import { PoolGate } from "@/components/pool/PoolGate";
import { JuniorPanel } from "@/components/karma/JuniorPanels";
import { ChatDotsIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { actingRole } from "@/lib/client/members";
import { useResource } from "@/lib/client/useResource";

export default function MemberPage() {
  const { mid } = useParams<{ mid: string }>();
  return (
    <PoolGate>
      {(detail, poolId) => (
        <div className="flex w-full max-w-[610px] flex-col gap-[70px] lg:ml-[21px]">
          <Profile detail={detail} poolId={poolId} memberId={mid} />
        </div>
      )}
    </PoolGate>
  );
}

type Role = "SENIOR" | "JUNIOR" | "OBSERVER";
/** Who may open a real-name chat with whom (backend-4 DIRECT rules): พี่↔พี่, น้อง↔น้อง, น้อง→พี่. */
const canDm = (me: Role, them: Role) => (me === "SENIOR" && them === "SENIOR") || (me === "JUNIOR" && them !== "OBSERVER");

/**
 * Wireframe 014 "คะแนนวิบากกรรมคนอื่น (Profile)": real picture + name with the contacts beside it, the
 * alias row when I may see it (server decides), the message button, and the score ("??" when hidden,
 * hover explains). A น้อง's profile adds the reveal panel after reveal day (FYI #55).
 */
function Profile({ detail, poolId, memberId }: { detail: PoolDetailResponse; poolId: number; memberId: string }) {
  const router = useRouter();
  const profile = useResource<MemberProfileResponse>(`/api/pools/${poolId}/members/${encodeURIComponent(memberId)}`);
  const revealed = detail.pool.phase === "REVEALED";
  const isJunior = profile.data?.member.role === "JUNIOR";
  const reveal = useResource<RevealResult>(revealed && isJunior ? `/api/pools/${poolId}/reveal` : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!profile.data) {
    return (
      <section className="rounded-[20px] bg-surface p-6 shadow-card">
        {profile.error ? <ErrorBanner>{profile.error.message}</ErrorBanner> : <Spinner label={t.common.loading} />}
      </section>
    );
  }

  const { member, score, hidden } = profile.data;
  const pair = reveal.data?.pairs.find((p) => p.junior.memberId === member.id);
  const showDm = !member.isMe && canDm(actingRole(detail.member), member.role);

  async function openDm() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<RoomResponse>(`/api/pools/${poolId}/dm`, { method: "POST", body: { targetMemberId: member.id } });
      router.push(`/pools/${poolId}/chat/${res.room.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <section aria-label={t.profile.title} className="w-full rounded-[20px] bg-surface px-6 pb-9 pt-6 shadow-card">
        <div className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] items-center gap-x-6 gap-y-3">
          <div className="flex items-center gap-[18px]">
            <Avatar name={member.nickname} avatarKey={member.photoKey} size={50} />
            <h1 className="break-words text-[17px] font-semibold">{member.realName}</h1>
          </div>
          <p className="break-words text-[15px]">{member.contact1 ?? <span className="text-muted">{t.profile.noContact}</span>}</p>
          {member.avatarName ? (
            <>
              <div className="flex items-center gap-[18px]">
                <Avatar name={member.avatarName} avatarKey={member.avatarKey} size={50} />
                <p className="break-words text-[15px] font-bold">{member.avatarName}</p>
              </div>
              <p className="break-words text-[15px]">{member.contact2 ?? ""}</p>
            </>
          ) : member.contact2 ? (
            <>
              <span />
              <p className="break-words text-[15px]">{member.contact2}</p>
            </>
          ) : null}
        </div>

        {showDm ? (
          <div className="mt-5 flex flex-col items-end gap-2">
            {error ? <ErrorBanner>{error}</ErrorBanner> : null}
            <button
              type="button"
              onClick={() => void openDm()}
              disabled={busy}
              title={t.profile.messageHelp}
              className="flex items-center gap-2 rounded-full bg-tint px-5 py-2 font-semibold text-ink transition-colors hover:bg-[#cfe6f3] disabled:opacity-60"
            >
              <ChatDotsIcon size={24} />
              {busy ? t.common.loading : t.profile.message}
            </button>
          </div>
        ) : null}

        {member.role !== "OBSERVER" ? (
          <div className="mt-6 flex flex-col items-center">
            <h2 className="text-[15px] font-semibold">{t.karma.score}</h2>
            <p className="group relative mt-1 cursor-help text-[72px] font-bold leading-none tabular-nums" tabIndex={0} aria-describedby="karma-help">
              <span aria-label={hidden ? t.profile.scoreHiddenLabel : undefined}>{hidden || score === null ? "??" : score}</span>
              <span
                id="karma-help"
                role="tooltip"
                className="pointer-events-none absolute left-1/2 top-full z-10 mt-2 w-[280px] -translate-x-1/2 rounded-control bg-ink px-4 py-3 text-left text-sm font-normal leading-snug text-white opacity-0 shadow-float transition-opacity group-hover:opacity-100 group-focus:opacity-100"
              >
                {hidden ? t.profile.scoreHidden : t.karma.scoreHelp}
              </span>
            </p>
          </div>
        ) : (
          <p className="mt-6 text-center text-muted">{t.karma.observer}</p>
        )}
      </section>

      {pair ? (
        <JuniorPanel
          avatar={pair.senior.avatarName ? { name: pair.senior.avatarName, photoKey: pair.senior.avatarKey } : null}
          real={{ name: pair.senior.realName, photoKey: pair.senior.photoKey }}
          score={score ?? 0}
          hints={null}
          note={score === null ? undefined : t.profile.hintsGot([50, 100].filter((n) => score >= n).length, 2)}
          guess={{ guessed: pair.guess?.guessed ?? null, correct: pair.guess ? pair.guess.correct : null }}
          revealed
        />
      ) : null}
    </>
  );
}
