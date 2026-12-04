"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { HouseForm } from "@/components/pool/HouseForm";
import { PairingBoard } from "@/components/pool/PairingBoard";
import { RevealControl } from "@/components/pool/RevealControl";
import { Card } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";

/**
 * House settings (wireframe 004), reached from Pool Info › ••• › ตั้งค่าบ้าน (admins only):
 * the house form with the join codes, then pairing management, then the reveal switch (design-todo F).
 * One page, no separate menus.
 */
export default function SettingsPage() {
  return (
    <PoolGate>
      {({ pool, member, codes }, poolId) =>
        member.isAdmin ? (
          <section aria-label={t.settings.title} className="w-full rounded-[24px] bg-surface px-5 py-12 shadow-card sm:px-10">
            <h1 className="sr-only">{t.settings.title}</h1>
            <HouseForm
              key={[pool.name, pool.description, pool.startAt, pool.endAt, pool.phase].join("|")}
              pool={pool}
              poolId={poolId}
              codes={codes}
            >
              <PairingBoard pool={pool} poolId={poolId} />
            </HouseForm>
            <RevealControl pool={pool} poolId={poolId} />
          </section>
        ) : (
          <Card>
            <EmptyState title={t.admin.adminOnly} />
          </Card>
        )
      }
    </PoolGate>
  );
}
