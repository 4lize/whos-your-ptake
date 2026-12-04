"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Feedback";
import { Chip } from "@/components/ui/Extras";
import { Feed } from "@/components/feed/Feed";
import { t } from "@/lib/client/copy";
import { fmtDateTime } from "@/lib/client/format";

/** House home: summary card, then the posts feed. */
export default function HousePage() {
  return (
    <PoolGate>
      {({ pool, member, needsAvatar }, poolId) => (
        <>
          <Card>
            <div className="flex flex-wrap gap-2">
              <Chip tone={pool.phase === "RUNNING" ? "success" : "neutral"}>{t.phase[pool.phase]}</Chip>
              <Chip tone="brand">{t.role[member.role]}</Chip>
            </div>
            <h1 className="mt-3 text-[28px] font-bold leading-tight">{pool.name}</h1>
            <p className="text-muted">
              {t.house.starts} {fmtDateTime(pool.startAt)} · {t.house.ends} {fmtDateTime(pool.endAt)}
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              {member.role !== "OBSERVER" ? <LinkButton href={`/pools/${poolId}/chat`}>{t.house.goChat}</LinkButton> : null}
              <LinkButton href={`/pools/${poolId}/info`} variant="secondary">{t.house.goInfo}</LinkButton>
            </div>
          </Card>
          {needsAvatar && pool.phase === "UPCOMING" ? (
            <Card className="flex flex-wrap items-center justify-between gap-4 border-2 border-brand">
              <div>
                <h2 className="text-lg font-bold">{t.house.avatarNeededTitle}</h2>
                <p className="text-muted">{t.house.avatarNeededBody}</p>
              </div>
              <LinkButton href={`/pools/${poolId}/avatar`}>{t.house.goAvatar}</LinkButton>
            </Card>
          ) : null}
          <Feed
            key={poolId}
            poolId={poolId}
            canPost={member.role !== "OBSERVER" && pool.phase !== "UPCOMING"}
            canAskMission={member.role === "SENIOR" && pool.phase === "RUNNING"}
          />
        </>
      )}
    </PoolGate>
  );
}
