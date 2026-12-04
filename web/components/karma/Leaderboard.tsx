"use client";

import Link from "next/link";
import type { LeaderboardResponse } from "@/lib/contracts/karma";
import { fullName } from "@/components/pool/MemberRow";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

/**
 * Wireframe 024 "แรงค์พี่ที่สร้างวิบากกรรม": a plain table (อันดับ · ชื่อ · คะแนน) in a light grey box.
 * Real names only. Not rendered for a น้อง before reveal (the server answers 403).
 */
export function Leaderboard({ poolId }: { poolId: number }) {
  const res = useResource<LeaderboardResponse>(`/api/pools/${poolId}/leaderboard`);
  const data = res.data;
  return (
    <section className="w-full rounded-[20px] bg-surface px-8 pb-7 pt-8 shadow-card">
      <h2 className="text-center text-[15px] font-semibold">{t.karma.rankTitle}</h2>
      {res.error ? <div className="mt-3"><ErrorBanner>{res.error.message}</ErrorBanner></div> : null}
      {res.loading ? <div className="mt-3"><Spinner label={t.common.loading} /></div> : null}
      {data ? (
        <div className="mt-3 rounded-[20px] bg-[#f4f6f8] px-10 py-5">
          <table className="w-full text-[16px]">
            <thead>
              <tr className="text-[14px] font-semibold">
                <th scope="col" className="w-[90px] pb-1 text-left font-semibold">{t.karma.rankCols.rank}</th>
                <th scope="col" className="pb-1 text-left font-semibold">{t.karma.rankCols.name}</th>
                <th scope="col" className="w-[90px] pb-1 text-center font-semibold">{t.karma.rankCols.score}</th>
              </tr>
            </thead>
            <tbody>
              {data.top.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-2 text-center text-muted">{t.house.nobody}</td>
                </tr>
              ) : null}
              {data.top.map((row) => (
                <tr key={row.member.memberId} className={row.member.isMe ? "font-bold text-brand" : ""}>
                  <td className="py-0.5 pl-3 tabular-nums">{row.rank}</td>
                  <td className="py-0.5">
                    <Link href={`/pools/${poolId}/members/${row.member.memberId}`} className="hover:underline">
                      {fullName(row.member)}
                      {row.member.isMe ? ` · ${t.house.you}` : ""}
                    </Link>
                  </td>
                  <td className="py-0.5 text-center tabular-nums">{row.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.me && !data.top.some((r) => r.member.isMe) ? (
            <p className="mt-2 border-t border-line pt-2 text-sm font-semibold text-brand">{t.leaderboard.mine(data.me.rank, data.me.score)}</p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
