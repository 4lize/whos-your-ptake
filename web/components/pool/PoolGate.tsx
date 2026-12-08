"use client";

import type { ReactNode } from "react";
import type { PoolDetailResponse } from "@/lib/contracts/pools";
import { LinkButton } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";

/** Every house page starts here: wait for "my role in this house", or explain why we can't. */
export function PoolGate({ children }: { children: (detail: PoolDetailResponse, poolId: number) => ReactNode }) {
  const { poolId, current } = useShell();
  if (current.data && poolId) return <>{children(current.data, poolId)}</>;
  if (current.error) {
    return (
      <Card className="flex flex-col items-start gap-4">
        <ErrorBanner>{current.error.message}</ErrorBanner>
        <LinkButton href="/" variant="secondary">{t.house.backToMine}</LinkButton>
      </Card>
    );
  }
  return (
    <Card>
      <Spinner label={t.common.loading} />
    </Card>
  );
}
