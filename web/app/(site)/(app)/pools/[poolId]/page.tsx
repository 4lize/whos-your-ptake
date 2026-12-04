"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { LinkButton } from "@/components/ui/Button";
import { Card } from "@/components/ui/Feedback";
import { Feed } from "@/components/feed/Feed";
import { t } from "@/lib/client/copy";

/**
 * The house's home = its feed (wireframe 001; owner 17:00: no dashboard, no summary card).
 * The only extra is the reminder for a พี่ who still has no avatar (needed before chatting).
 */
export default function HousePage() {
  return (
    <PoolGate>
      {({ pool, member, needsAvatar }, poolId) => (
        <div className="flex w-full max-w-[568px] flex-col gap-9">
          {needsAvatar ? (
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
        </div>
      )}
    </PoolGate>
  );
}
