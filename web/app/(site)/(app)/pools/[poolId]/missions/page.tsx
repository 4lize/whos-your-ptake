"use client";

import { useState } from "react";
import type { MissionView } from "@/lib/contracts/missions";
import type { MemberView } from "@/lib/contracts/pools";
import type { FeedResponse, PersonRef } from "@/lib/contracts/posts";
import { PoolGate } from "@/components/pool/PoolGate";
import { ComposeFab } from "@/components/feed/ComposeFab";
import { MissionStrip } from "@/components/feed/MissionStrip";
import { PostCard } from "@/components/feed/PostCard";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ConfirmDialog, EmptyState } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { actingRole } from "@/lib/client/members";
import { useResource } from "@/lib/client/useResource";
import { avatarPicOf, imageOf, photoOf } from "@/lib/client/images";

export default function MissionsPage() {
  return (
    <PoolGate>
      {({ member }, poolId) => (
        <div className="flex w-full max-w-[588px] flex-col gap-12 lg:ml-[25px]">
          {actingRole(member) === "SENIOR" ? (
            <Missions poolId={poolId} />
          ) : (
            <Card>
              <EmptyState title={t.mission.seniorOnly} />
            </Card>
          )}
        </div>
      )}
    </PoolGate>
  );
}

const live = (m: MissionView) => m.status === "ACCEPTED" || m.status === "SUBMITTED";

/**
 * Wireframe 012: on top the missions in progress (mine to do, or mine to confirm) with ขอยกเลิก /
 * สำเร็จ; below, the mission posts as feed cards with the heart and the blue handshake strip
 * (= รับภารกิจ: the server then drops a "สนใจทำภารกิจ" card into my chat with the owner, frame 008).
 */
function Missions({ poolId }: { poolId: number }) {
  const open = useResource<{ missions: MissionView[] }>(`/api/pools/${poolId}/missions?view=open`, 15000);
  const asked = useResource<{ missions: MissionView[] }>(`/api/pools/${poolId}/missions?view=asked`, 15000);
  const taken = useResource<{ missions: MissionView[] }>(`/api/pools/${poolId}/missions?view=taken`, 15000);
  const seniors = useResource<{ members: MemberView[] }>(`/api/pools/${poolId}/members?role=SENIOR`);
  // Likes live on the post, so read them from the feed (missions are among the newest posts).
  const feed = useResource<FeedResponse>(`/api/pools/${poolId}/posts?limit=50`);
  const [note, setNote] = useState<string | null>(null);

  const reload = async () => {
    await Promise.all([open.reload(), asked.reload(), taken.reload(), feed.reload()]);
  };
  const avatarOf = (id: number) => seniors.data?.members.find((m) => m.id === id);
  const postOf = (postId: number) => feed.data?.posts.find((p) => p.id === postId);

  const doing = [...(taken.data?.missions ?? []), ...(asked.data?.missions ?? [])].filter(live);
  const posts = [...(open.data?.missions ?? []), ...(asked.data?.missions ?? []).filter((m) => m.status === "OPEN")].sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
  const error = open.error ?? asked.error ?? taken.error;
  const loading = open.loading || asked.loading || taken.loading;

  return (
    <>
      {note ? <p role="status" className="rounded-card bg-success-bg px-5 py-3 font-semibold text-success">{note}</p> : null}
      {error ? <ErrorBanner>{error.message}</ErrorBanner> : null}
      {loading ? <Spinner label={t.common.loading} /> : null}

      <section aria-label={t.mission.doing} className="flex flex-col gap-4">
        <h1 className="sr-only">{t.mission.doing}</h1>
        {!loading && doing.length === 0 ? (
          <p className="rounded-[20px] bg-surface px-6 py-5 text-muted shadow-card">{t.mission.noneDoing}</p>
        ) : null}
        {doing.map((m) => {
          const other = m.isDoer ? m.owner : m.doer;
          return <DoingCard key={m.id} mission={m} person={other} alias={other ? avatarOf(other.memberId) : undefined} onChanged={reload} />;
        })}
      </section>

      <section aria-label={t.mission.title} className="flex flex-col gap-9">
        {open.data && posts.length === 0 ? (
          <Card>
            <EmptyState title={t.mission.noOpen} />
          </Card>
        ) : null}
        {posts.map((m) => {
          const post = postOf(m.postId);
          return (
            <PostCard
              key={m.id}
              post={{
                id: m.postId,
                body: m.body,
                imageUrl: imageOf(m) ?? imageOf(post),
                createdAt: m.createdAt,
                author: { ...m.owner, isMe: m.isOwner },
                likes: post?.likes ?? 0,
                likedByMe: post?.likedByMe ?? false,
              }}
              title={m.title}
              strip={<InterestStrip mission={m} onDone={async () => {
                setNote(t.mission.interestDone);
                await reload();
              }} />}
            />
          );
        })}
      </section>

      <ComposeFab
        poolId={poolId}
        canAskMission
        startAsMission
        onPosted={(n) => {
          setNote(n);
          void reload();
        }}
      />
    </>
  );
}

function InterestStrip({ mission: m, onDone }: { mission: MissionView; onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (m.isOwner) return <MissionStrip label={t.mission.mineNote(m.interestCount)} note={t.mission.mineNote(m.interestCount)} />;
  if (m.iAmInterested) return <MissionStrip label={t.mission.interestedNote} note={t.mission.interestedNote} />;
  return (
    <>
      {error ? <p role="alert" className="self-center px-2 text-sm text-danger">{error}</p> : null}
      <MissionStrip
        label={t.mission.interest}
        busy={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api(`/api/missions/${m.id}/interest`, { method: "POST" });
            await onDone();
          } catch (err) {
            setError(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

/** Top card of 012: the other พี่ (alias big, real picture small), "ภารกิจ <name>", ขอยกเลิก / สำเร็จ. */
function DoingCard({
  mission: m,
  person,
  alias,
  onChanged,
}: {
  mission: MissionView;
  person: PersonRef | null;
  alias: MemberView | undefined;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);

  async function act(command: "submit" | "confirm" | "cancel") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/missions/${m.id}/${command}`, { method: "POST" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await onChanged();
      setBusy(false);
      setConfirmCancel(false);
    }
  }

  // สำเร็จ = the doer sends the work in, then the owner confirms it.
  const doneAction = m.isDoer && m.status === "ACCEPTED" ? "submit" : m.isOwner && m.status === "SUBMITTED" ? "confirm" : null;
  const waiting = m.isDoer ? t.mission.waitOwner : t.mission.waitDoer;

  return (
    <article className="w-full rounded-[20px] bg-surface px-6 pb-3 pt-[18px] shadow-card">
      <div className="flex items-center gap-[18px]">
        {person && alias?.avatarName ? (
          <StackedAvatar size={50} back={{ name: alias.avatarName, avatarKey: alias.avatarKey, url: avatarPicOf(alias) }} front={{ name: person.nickname, avatarKey: person.photoKey, url: photoOf(person) }} />
        ) : person ? (
          <Avatar name={person.nickname} avatarKey={person.photoKey} url={photoOf(person)} size={50} />
        ) : null}
        <div className="min-w-0 leading-tight">
          <p className="break-words text-[15px] font-bold">{alias?.avatarName ?? person?.realName}</p>
          {alias?.avatarName && person ? <p className="text-[11px] text-muted">{person.realName}</p> : null}
        </div>
      </div>
      <h2 className="ml-[95px] mt-5 break-words text-[15px] font-bold">
        {t.mission.titlePrefix} {m.title}
      </h2>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-6 pr-3">
        <button
          type="button"
          onClick={() => setConfirmCancel(true)}
          disabled={busy}
          className="h-[41px] rounded-full bg-[#e03a3a] px-3 text-[15px] font-bold text-white transition-colors hover:bg-[#c92f2f] disabled:opacity-60"
        >
          {t.mission.requestCancel}
        </button>
        <button
          type="button"
          onClick={() => doneAction && void act(doneAction)}
          disabled={busy || !doneAction}
          title={doneAction ? undefined : waiting}
          className="h-[41px] min-w-[86px] rounded-full bg-[#3cb14a] px-4 text-[15px] font-bold text-white transition-colors hover:bg-[#329a3e] disabled:bg-[#9fd5a6]"
        >
          {doneAction ? t.mission.done : waiting}
        </button>
      </div>
      <ConfirmDialog open={confirmCancel} title={`${t.mission.cancel}?`} confirmLabel={t.mission.cancel} busy={busy} onClose={() => setConfirmCancel(false)} onConfirm={() => void act("cancel")}>
        {t.mission.cancelBody}
      </ConfirmDialog>
    </article>
  );
}
