import type { ReactNode } from "react";
import type { PostView } from "@/lib/contracts/posts";
import { Avatar } from "@/components/ui/Avatar";
import { LikeButton } from "./LikeButton";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { imageOf, photoOf } from "@/lib/client/images";

/**
 * Wireframe 001 / 012 post card: picture + name, the text (a mission's name is its first line),
 * then the footer: heart + count on the left and, for missions, `strip` on the right (the blue
 * handshake strip of 012).
 */
export function PostCard({
  post,
  title,
  strip,
}: {
  post: Pick<PostView, "id" | "body" | "createdAt" | "author" | "likes" | "likedByMe"> & { imageUrl?: string | null };
  title?: string;
  strip?: ReactNode;
}) {
  return (
    <article className="w-full overflow-hidden rounded-[24px] bg-surface shadow-card">
      <header className="flex items-center gap-[18px] px-6 pt-[18px]">
        <Avatar name={post.author.nickname} avatarKey={post.author.photoKey} url={photoOf(post.author)} size={50} />
        <div className="min-w-0 leading-snug">
          <p className="break-words text-[17px] font-semibold">{post.author.realName}</p>
          <time dateTime={post.createdAt} className="text-[13px] text-muted">{fmtWhen(post.createdAt)}</time>
        </div>
      </header>
      <div className="px-6 pb-5 pt-5 text-[16px] leading-[1.45]">
        {title ? <p className="mb-5 break-words font-medium">{title}</p> : null}
        <p className="whitespace-pre-wrap break-words">{post.body}</p>
        {imageOf(post) ? (
          // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
          <img src={imageOf(post)!} alt={t.feed.photoAlt} loading="lazy" className="mt-4 max-h-[520px] w-full rounded-card bg-page object-contain" />
        ) : null}
      </div>
      <footer className="flex min-h-[65px] items-stretch">
        <div className="flex flex-1 items-center px-6">
          <LikeButton post={post} />
        </div>
        {strip}
      </footer>
    </article>
  );
}
