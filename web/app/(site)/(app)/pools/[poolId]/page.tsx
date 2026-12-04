"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Feedback";
import { Feed } from "@/components/feed/Feed";
import { t } from "@/lib/client/copy";
import { actingRole, isIdle } from "@/lib/client/members";

/**
 * The house's home = its feed (wireframe 001; owner 17:00: no dashboard, no summary card).
 * The only extras are the reminder for a พี่ who still has no avatar (needed before chatting) and, after the
 * start, the note for someone with no pair (observer rights until paired).
 */
export default function HousePage() {
  return (
    <PoolGate>
      {({ pool, member, needsAvatar }, poolId) => (
        <div className="flex w-full max-w-[568px] flex-col gap-9">
          {needsAvatar && !isIdle(member) ? (
            <Card className="flex flex-wrap items-center justify-between gap-4 border-2 border-brand">
              <div>
                <h2 className="text-lg font-bold">{t.house.avatarNeededTitle}</h2>
                <p className="text-muted">{t.house.avatarNeededBody}</p>
              </div>
              <LinkButton href={`/pools/${poolId}/avatar`}>{t.house.goAvatar}</LinkButton>
            </Card>
          ) : null}
          {isIdle(member) ? <p className="rounded-card bg-surface p-4 text-center text-muted shadow-card">{t.idle}</p> : null}
          <Feed
            key={poolId}
            poolId={poolId}
            canPost={actingRole(member) !== "OBSERVER" && pool.phase !== "UPCOMING"}
            canAskMission={actingRole(member) === "SENIOR" && pool.phase === "RUNNING"}
          />
        </div>
      )}
    </PoolGate>
  );
}
