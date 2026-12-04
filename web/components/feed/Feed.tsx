"use client";

import { useState } from "react";
import type { FeedResponse, PostView } from "@/lib/contracts/posts";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { PostCard } from "./PostCard";
import { PostComposer } from "./PostComposer";

/** House feed, newest first. What is visible (e.g. missions only to พี่) is the server's choice. */
export function Feed({ poolId, canPost, canAskMission }: { poolId: number; canPost: boolean; canAskMission: boolean }) {
  const first = useResource<FeedResponse>(`/api/pools/${poolId}/posts`);
  const [older, setOlder] = useState<{ posts: PostView[]; nextCursor: number | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
      {canPost ? (
        <PostComposer
          poolId={poolId}
          canAskMission={canAskMission}
          onPosted={() => {
            setOlder(null);
            void first.reload();
          }}
        />
      ) : null}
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
    </>
  );
}
