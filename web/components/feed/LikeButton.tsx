"use client";

import { useState } from "react";
import type { PostView } from "@/lib/contracts/posts";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/**
 * Like / unlike. The server's count is the truth: we keep our own answer only until the feed
 * brings the same state (older pages are not re-fetched, so the answer has to live here).
 */
export function LikeButton({ post }: { post: PostView }) {
  const [mine, setMine] = useState<{ likes: number; liked: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const liked = mine?.liked ?? post.likedByMe;
  const likes = mine?.likes ?? post.likes;

  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ likes: number }>(`/api/posts/${post.id}/like`, { method: liked ? "DELETE" : "POST" });
      setMine({ likes: res.likes, liked: !liked });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-line pt-3">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={liked}
        className={`rounded-full px-4 py-1.5 font-semibold ${liked ? "bg-brand text-white hover:bg-brand-hover" : "bg-page text-link hover:bg-tint"}`}
      >
        {liked ? t.feed.liked : t.feed.like}
      </button>
      {likes > 0 ? <span className="text-sm text-muted">{t.feed.likes(likes)}</span> : null}
      {error ? <span role="alert" className="text-sm font-medium text-danger">{error}</span> : null}
    </div>
  );
}
