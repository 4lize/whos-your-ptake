"use client";

import type { KarmaMeResponse, KarmaTypeValue } from "@/lib/contracts/karma";
import { PoolGate } from "@/components/pool/PoolGate";
import { GuessCard, HintCards } from "@/components/karma/JuniorPanels";
import { Leaderboard } from "@/components/karma/Leaderboard";
import { SeniorHints } from "@/components/karma/SeniorHints";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { EmptyState, Meter } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { useResource } from "@/lib/client/useResource";

export default function KarmaPage() {
  return (
    <PoolGate>
      {({ member, pool }, poolId) =>
        member.role === "OBSERVER" ? (
          <>
            <Card>
              <EmptyState title={t.karma.observer} />
            </Card>
            <Leaderboard poolId={poolId} />
          </>
        ) : (
          <>
            <MyKarma poolId={poolId} />
            {member.role === "JUNIOR" ? (
              <>
                <HintCards poolId={poolId} />
                <GuessCard poolId={poolId} revealed={pool.phase === "REVEALED"} />
              </>
            ) : (
              <SeniorHints poolId={poolId} revealed={pool.phase === "REVEALED"} />
            )}
            {member.role === "SENIOR" || pool.phase === "REVEALED" ? <Leaderboard poolId={poolId} /> : null}
          </>
        )
      }
    </PoolGate>
  );
}

function MyKarma({ poolId }: { poolId: number }) {
  const res = useResource<KarmaMeResponse>(`/api/pools/${poolId}/karma/me`);
  const data = res.data;
  const today = data ? (Object.entries(data.today) as [KarmaTypeValue, { used: number; cap: number; points: number }][]) : [];

  return (
    <Card>
      <h1 className="text-[28px] font-bold leading-tight">{t.karma.title}</h1>
      {res.error ? <ErrorBanner>{res.error.message}</ErrorBanner> : null}
      {res.loading ? <Spinner label={t.common.loading} /> : null}
      {data ? (
        <div className="mt-4 grid gap-6 md:grid-cols-[200px_minmax(0,1fr)]">
          <div className="flex flex-col items-center justify-center rounded-card bg-tint p-6 text-center">
            <p className="text-[56px] font-bold leading-none text-link">{data.total}</p>
            <p className="mt-2 font-semibold">{t.karma.total}</p>
          </div>
          <section>
            <h2 className="font-bold">{t.karma.today}</h2>
            <ul className="mt-2 flex flex-col gap-2">
              {today.map(([type, q]) => (
                <li key={type}>
                  <div className="flex justify-between gap-3">
                    <span>
                      {t.karma.types[type]} <span className="text-sm text-muted">{t.karma.perTime(q.points)}</span>
                    </span>
                    <span className="font-semibold tabular-nums">{q.used}/{q.cap}</span>
                  </div>
                  <Meter max={q.cap} value={q.used} label={t.karma.types[type]} />
                </li>
              ))}
            </ul>
          </section>
          <section className="md:col-span-2">
            <h2 className="font-bold">{t.karma.recent}</h2>
            {data.recent.length === 0 ? <p className="text-muted">{t.karma.noRecent}</p> : null}
            <ul className="divide-y divide-line">
              {data.recent.slice(0, 6).map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-1.5">
                  <span>{t.karma.types[e.type]}</span>
                  <span className="text-sm text-muted">{fmtWhen(e.createdAt)}</span>
                  <span className="w-12 text-right font-bold text-success">+{e.points}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
    </Card>
  );
}
