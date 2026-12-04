import Link from "next/link";
import type { PostView } from "@/lib/contracts/posts";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Feedback";
import { Chip } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { LikeButton } from "./LikeButton";
import { fmtWhen } from "@/lib/client/format";
import { fullName } from "@/components/pool/MemberRow";

export function PostCard({ post, poolId }: { post: PostView; poolId: number }) {
  return (
    <Card as="article">
      <header className="flex items-center gap-3">
        <Avatar name={post.author.nickname} avatarKey={post.author.photoKey} />
        <div className="leading-snug">
          <p className="font-semibold">{fullName(post.author)}</p>
          <time dateTime={post.createdAt} className="text-sm text-muted">{fmtWhen(post.createdAt)}</time>
        </div>
      </header>
      {post.mission ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Chip tone="tag">{t.mission.tags[post.mission.tag].short}</Chip>
          <Chip tone={post.mission.status === "CONFIRMED" ? "success" : "neutral"}>{t.mission.status[post.mission.status]}</Chip>
          <h2 className="w-full text-lg font-bold">{post.mission.title}</h2>
        </div>
      ) : null}
      <p className="mt-2 whitespace-pre-wrap break-words">{post.body}</p>
      {post.mission ? (
        <Link href={`/pools/${poolId}/missions`} className="mt-3 inline-block font-semibold text-link hover:underline">
          {t.feed.openMission}
        </Link>
      ) : null}
      <LikeButton post={post} />
    </Card>
  );
}
