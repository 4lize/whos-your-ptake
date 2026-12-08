"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";

/**
 * "/" has no page of its own (owner 17:00: no "my houses" dashboard): open the feed of the house
 * last used, or my first house. In no house yet → the empty feed area says "กรุณาเข้าบ้าน" with no
 * button; joining is only through "เข้าบ้านเพิ่ม" in the left bar.
 */
export default function Home() {
  const { poolId, myPools } = useShell();
  const router = useRouter();

  useEffect(() => {
    if (poolId) router.replace(`/pools/${poolId}`);
  }, [poolId, router]);

  if (myPools.error) return <ErrorBanner>{myPools.error.message}</ErrorBanner>;
  if (!myPools.data || poolId) return <Spinner label={t.common.loading} />;
  return (
    <div className="flex min-h-[60vh] w-full max-w-[568px] flex-col items-center justify-center gap-2 text-center">
      <p className="text-[28px] font-bold text-ink">{t.home.pleaseJoin}</p>
      <p className="text-muted">{t.home.pleaseJoinHint}</p>
    </div>
  );
}
