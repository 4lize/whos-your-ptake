"use client";

import { useState } from "react";
import type { FeedResponse, PostView } from "@/lib/contracts/posts";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { Overlay } from "@/components/ui/Overlay";
import { WriteIcon } from "@/components/icons";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { PostCard } from "./PostCard";
import { PostComposer } from "./PostComposer";

/**
 * House feed (wireframe 001), newest first; the round pencil button bottom-right opens the composer
 * overlay (002). What is visible (e.g. missions only to พี่) is the server's choice.
 */
export function Feed({ poolId, canPost, canAskMission }: { poolId: number; canPost: boolean; canAskMission: boolean }) {
  const first = useResource<FeedResponse>(`/api/pools/${poolId}/posts`);
  const [older, setOlder] = useState<{ posts: PostView[]; nextCursor: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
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
      {posts.map((p) => <PostCard key={p.id} post={p} poolId={poolId} />)}
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {cursor ? <Button variant="secondary" busy={busy} onClick={more} className="self-center">{t.feed.more}</Button> : null}
      {canPost ? (
        <>
          <button
            type="button"
            onClick={() => setWriting(true)}
            aria-label={t.home.write}
            title={t.home.write}
            className="fixed bottom-6 right-6 z-20 flex size-[70px] items-center justify-center rounded-full bg-surface text-ink shadow-float transition hover:bg-tint hover:text-brand lg:bottom-[43px] lg:right-[84px]"
          >
            <WriteIcon size={40} />
          </button>
          <Overlay open={writing} onClose={() => setWriting(false)} label={t.feed.composerTitle}>
            <PostComposer
              poolId={poolId}
              canAskMission={canAskMission}
              onPosted={(n) => {
                setWriting(false);
                setNote(n);
                setOlder(null);
                void first.reload();
              }}
            />
          </Overlay>
        </>
      ) : null}
    </>
  );
}
