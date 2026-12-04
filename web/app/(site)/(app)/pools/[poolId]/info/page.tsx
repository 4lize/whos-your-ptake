"use client";

import type { MemberView, PoolDetailResponse } from "@/lib/contracts/pools";
import type { MemberRole } from "@/lib/contracts/common";
import { PoolGate } from "@/components/pool/PoolGate";
import { MemberRow } from "@/components/pool/MemberRow";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, CopyButton } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { fmtCode, fmtDateTime } from "@/lib/client/format";
import { useResource } from "@/lib/client/useResource";

export default function InfoPage() {
  return <PoolGate>{(detail, poolId) => <Info detail={detail} poolId={poolId} />}</PoolGate>;
}

function Info({ detail: { pool, member, codes }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const members = useResource<{ members: MemberView[] }>(`/api/pools/${poolId}/members`);
  const byRole = (role: MemberRole) => members.data?.members.filter((m) => m.role === role) ?? [];

  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{pool.name}</h1>
        {pool.description ? <p className="mt-1 text-muted">{pool.description}</p> : null}
        <dl className="mt-4 grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          <dt className="font-semibold">{t.house.myRole}</dt>
          <dd className="flex flex-wrap gap-2">
            <Chip tone="brand">{t.role[member.role]}</Chip>
            {member.isAdmin ? <Chip tone="tag">{t.role.admin}</Chip> : null}
          </dd>
          <dt className="font-semibold">{t.house.starts}</dt>
          <dd>{fmtDateTime(pool.startAt)}</dd>
          <dt className="font-semibold">{t.house.ends}</dt>
          <dd>{fmtDateTime(pool.endAt)}</dd>
        </dl>
      </Card>

      {codes ? (
        <Card>
          <h2 className="text-[22px] font-bold">{t.house.codes}</h2>
          <p className="text-muted">{t.house.codesHint}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {([[t.house.seniorCode, codes.senior], [t.house.juniorCode, codes.junior]] as const).map(([label, code]) => (
              <div key={label} className="flex items-center justify-between gap-3 rounded-control bg-page px-4 py-3">
                <div>
                  <p className="text-sm text-muted">{label}</p>
                  <p className="text-[22px] font-bold tracking-widest">{fmtCode(code)}</p>
                </div>
                <CopyButton value={fmtCode(code)} what={label} />
              </div>
            ))}
          </div>
        </Card>
      ) : null}

      <Card>
        <h2 className="text-[22px] font-bold">{t.house.members}</h2>
        {members.error ? <ErrorBanner>{members.error.message}</ErrorBanner> : null}
        {members.loading ? <Spinner label={t.common.loading} /> : null}
        {members.data
          ? (["SENIOR", "JUNIOR", "OBSERVER"] as const).map((role) => (
              <section key={role} className="mt-4">
                <h3 className="font-semibold text-link">
                  {t.role[role]} ({byRole(role).length})
                </h3>
                {byRole(role).length === 0 ? <p className="text-muted">{t.house.nobody}</p> : null}
                <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">
                  {byRole(role).map((m) => (
                    <li key={m.id}>
                      <MemberRow member={m} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          : null}
      </Card>
    </>
  );
}
