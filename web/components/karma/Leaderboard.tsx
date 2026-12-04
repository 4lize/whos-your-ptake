"use client";

import Link from "next/link";
import type { LeaderboardResponse } from "@/lib/contracts/karma";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar } from "@/components/ui/Avatar";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

/** Top 10 พี่ by karma, real names only. Not rendered for a น้อง before reveal (the server answers 403). */
export function Leaderboard({ poolId }: { poolId: number }) {
  const res = useResource<LeaderboardResponse>(`/api/pools/${poolId}/leaderboard`);
  const data = res.data;
  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.leaderboard.title}</h2>
      <p className="text-muted">{t.leaderboard.subtitle}</p>
      {res.error ? <ErrorBanner>{res.error.message}</ErrorBanner> : null}
      {res.loading ? <Spinner label={t.common.loading} /> : null}
      {data?.me ? <p className="mt-2 font-semibold text-link">{t.leaderboard.mine(data.me.rank, data.me.score)}</p> : null}
      {data && data.top.length === 0 ? <p className="mt-2 text-muted">{t.house.nobody}</p> : null}
      <ol className="mt-3 flex flex-col gap-1">
        {data?.top.map((row) => (
          <li key={row.member.memberId}>
            <Link
              href={`/pools/${poolId}/members/${row.member.memberId}`}
              className={`flex items-center gap-3 rounded-control px-3 py-2 hover:bg-tint ${row.member.isMe ? "bg-tint" : ""}`}
            >
              <span className="w-8 text-center text-lg font-bold tabular-nums">{row.rank}</span>
              <Avatar name={row.member.nickname} avatarKey={row.member.photoKey} size={40} />
              <span className="min-w-0 flex-1 font-semibold">
                {fullName(row.member)}
                {row.member.isMe ? <span className="text-link"> · {t.house.you}</span> : null}
              </span>
              <span className="font-bold tabular-nums">{t.leaderboard.points(row.score)}</span>
            </Link>
          </li>
        ))}
      </ol>
    </Card>
  );
}
