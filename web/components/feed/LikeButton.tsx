"use client";

import { useState } from "react";
import type { PostView } from "@/lib/contracts/posts";
import { HeartIcon } from "@/components/icons";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/**
 * Wireframe 012 card footer: the Figma heart and the like count. Liked = the heart turns red
 * (glyph unchanged, colour only). The server's count is the truth: we keep our own answer only
 * until the feed brings the same state (older pages are not re-fetched).
 */
export function LikeButton({ post }: { post: Pick<PostView, "id" | "likes" | "likedByMe"> }) {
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
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={toggle}
        disabled={busy}
        aria-pressed={liked}
        aria-label={liked ? t.feed.liked : t.feed.like}
        title={liked ? t.feed.liked : t.feed.like}
        className={`-m-1 rounded-full p-1 transition-colors hover:bg-page ${liked ? "text-[#e0335a]" : "text-ink"}`}
      >
        <HeartIcon size={28} />
      </button>
      <span className="text-[17px] tabular-nums">{likes}</span>
      {error ? <span role="alert" className="text-sm font-medium text-danger">{error}</span> : null}
    </div>
  );
}
