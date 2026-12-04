"use client";

import { useState } from "react";
import type { FeedResponse, PostView } from "@/lib/contracts/posts";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { MissionStrip } from "./MissionStrip";
import { PostCard } from "./PostCard";
import { ComposeFab } from "./ComposeFab";

/**
 * House feed (wireframe 001), newest first; the round pencil button bottom-right opens the composer
 * overlay (002). What is visible (e.g. missions only to พี่) is the server's choice.
 */
export function Feed({ poolId, canPost, canAskMission }: { poolId: number; canPost: boolean; canAskMission: boolean }) {
  const first = useResource<FeedResponse>(`/api/pools/${poolId}/posts`);
  const [older, setOlder] = useState<{ posts: PostView[]; nextCursor: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const head = first.data?.posts ?? [];
  const posts = [...head, ...(older?.posts.filter((p) => !head.some((h) => h.id === p.id)) ?? [])];
  const cursor = older ? older.nextCursor : (first.data?.nextCursor ?? null);

  async function more() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<FeedResponse>(`/api/pools/${poolId}/posts?cursor=${cursor}`);
      setOlder((o) => ({ posts: [...(o?.posts ?? []), ...res.posts], nextCursor: res.nextCursor }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {note ? <p role="status" className="rounded-card bg-success-bg px-5 py-3 font-semibold text-success">{note}</p> : null}
      {first.error ? <ErrorBanner>{first.error.message}</ErrorBanner> : null}
      {first.loading ? <Spinner label={t.common.loading} /> : null}
      {first.data && posts.length === 0 ? (
        <Card>
          <EmptyState title={t.feed.empty}>{t.feed.emptyBody}</EmptyState>
        </Card>
      ) : null}
      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          title={p.mission ? `${t.mission.titlePrefix} ${p.mission.title}` : undefined}
          strip={
            !p.mission ? undefined : p.mission.status !== "OPEN" ? (
              <MissionStrip label={t.mission.status[p.mission.status]} note={t.mission.status[p.mission.status]} />
            ) : p.author.isMe ? (
              <MissionStrip label={t.mission.mineNote(0)} note={t.mission.mineNote(0)} />
            ) : (
              <MissionStrip label={t.mission.interest} href={`/pools/${poolId}/missions`} />
            )
          }
        />
      ))}
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {cursor ? <Button variant="secondary" busy={busy} onClick={more} className="self-center">{t.feed.more}</Button> : null}
      {canPost ? (
        <ComposeFab
          poolId={poolId}
          canAskMission={canAskMission}
          onPosted={(n) => {
            setNote(n);
            setOlder(null);
            void first.reload();
          }}
        />
      ) : null}
    </>
  );
}
