"use client";

import { useState, type FormEvent } from "react";
import type { MemberView, PoolDetailResponse } from "@/lib/contracts/pools";
import type { PairingTable, PairingView } from "@/lib/contracts/pairings";
import { PoolGate } from "@/components/pool/PoolGate";
import { MemberRow, fullName } from "@/components/pool/MemberRow";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ConfirmDialog, EmptyState, SelectField } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

export default function AdminPage() {
  return (
    <PoolGate>
      {(detail, poolId) =>
        detail.member.isAdmin ? (
          <Pairing detail={detail} poolId={poolId} />
        ) : (
          <Card>
            <EmptyState title={t.admin.adminOnly} />
          </Card>
        )
      }
    </PoolGate>
  );
}

/** Group the flat pairing list by พี่: one พี่ can look after several น้อง. */
function bySenior(pairings: PairingView[]) {
  const map = new Map<number, { senior: MemberView; rows: PairingView[] }>();
  for (const p of pairings) {
    const g = map.get(p.senior.id) ?? { senior: p.senior, rows: [] };
    g.rows.push(p);
    map.set(p.senior.id, g);
  }
  return [...map.values()];
}

function Pairing({ detail: { pool }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const base = `/api/pools/${poolId}`;
  const table = useResource<PairingTable>(`${base}/pairings`);
  const members = useResource<{ members: MemberView[] }>(`${base}/members`);
  const [seniorId, setSeniorId] = useState("");
  const [juniorId, setJuniorId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"random" | PairingView | null>(null);
  const revealed = pool.phase === "REVEALED";

  const seniors = members.data?.members.filter((m) => m.role === "SENIOR") ?? [];
  const juniors = members.data?.members.filter((m) => m.role === "JUNIOR") ?? [];
  const observers = members.data?.members.filter((m) => m.role === "OBSERVER") ?? [];
  const paired = new Set(table.data?.pairings.map((p) => p.junior.id));

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await Promise.all([table.reload(), members.reload()]);
      setBusy(false);
      setConfirm(null);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(async () => {
      await api(`${base}/pairings`, { method: "POST", body: { seniorId: Number(seniorId), juniorId: Number(juniorId) } });
      setSeniorId("");
      setJuniorId("");
    });
  }

  return (
    <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[28px] font-bold leading-tight">{t.admin.title}</h1>
          <div className="flex flex-wrap gap-3">
            <LinkButton href={`/pools/${poolId}/info`} variant="secondary">{t.house.codes}</LinkButton>
            <Button disabled={pool.phase !== "UPCOMING"} onClick={() => setConfirm("random")}>{t.admin.random}</Button>
          </div>
        </div>
        {pool.phase !== "UPCOMING" ? <p className="mt-2 text-muted">{t.admin.randomLocked}</p> : null}
        {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
        {table.error ? <div className="mt-3"><ErrorBanner>{table.error.message}</ErrorBanner></div> : null}
      </Card>

      <Card>
        <h2 className="text-[22px] font-bold">{t.admin.pairs}</h2>
        {table.loading ? <Spinner label={t.common.loading} /> : null}
        {table.data && table.data.pairings.length === 0 ? <p className="text-muted">{t.admin.noPairs}</p> : null}
        {table.data && table.data.pairings.length > 0 ? (
          <div aria-hidden="true" className="mt-2 hidden grid-cols-2 gap-6 font-semibold text-link sm:grid">
            <span>{t.admin.senior}</span>
            <span>{t.admin.junior}</span>
          </div>
        ) : null}
        <ul className="divide-y divide-line">
          {bySenior(table.data?.pairings ?? []).map(({ senior, rows }) => (
            <li key={senior.id} className="grid gap-x-6 py-2 sm:grid-cols-2">
              <MemberRow member={senior} />
              <ul>
                {rows.map((p) => (
                  <li key={p.id}>
                    <MemberRow
                      member={p.junior}
                      trailing={
                        revealed ? null : (
                          <Button variant="ghost" onClick={() => setConfirm(p)} aria-label={`${t.admin.unpair} ${fullName(p.junior)}`}>
                            {t.admin.unpair}
                          </Button>
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card>

      {!revealed ? (
        <Card>
          <h2 className="text-[22px] font-bold">{t.admin.manual}</h2>
          <p className="text-muted">{t.admin.manualHint}</p>
          <form onSubmit={submit} className="mt-3 grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]">
            <SelectField label={t.admin.senior} value={seniorId} onChange={(e) => setSeniorId(e.target.value)}>
              <option value="">{t.admin.pickSenior}</option>
              {seniors.map((m) => (
                <option key={m.id} value={m.id}>{fullName(m)}</option>
              ))}
            </SelectField>
            <SelectField label={t.admin.junior} value={juniorId} onChange={(e) => setJuniorId(e.target.value)}>
              <option value="">{t.admin.pickJunior}</option>
              {juniors.map((m) => (
                <option key={m.id} value={m.id}>
                  {fullName(m)}
                  {paired.has(m.id) ? ` · ${t.admin.hasPair}` : ""}
                </option>
              ))}
            </SelectField>
            <Button type="submit" busy={busy} disabled={!seniorId || !juniorId}>{t.admin.pair}</Button>
          </form>
        </Card>
      ) : null}

      <Card className="grid gap-6 sm:grid-cols-2">
        {([[t.admin.unpairedSeniors, table.data?.unpairedSeniors], [t.admin.unpairedJuniors, table.data?.unpairedJuniors]] as const).map(([title, list]) => (
          <section key={title}>
            <h2 className="text-lg font-bold">{title} ({list?.length ?? 0})</h2>
            {list?.length === 0 ? <p className="text-muted">{t.house.nobody}</p> : null}
            {list?.map((m) => <MemberRow key={m.id} member={m} />)}
          </section>
        ))}
        {observers.length > 0 ? (
          <section className="sm:col-span-2">
            <h2 className="text-lg font-bold">{t.admin.observers} ({observers.length})</h2>
            {observers.map((m) => <MemberRow key={m.id} member={m} />)}
          </section>
        ) : null}
      </Card>

      <ConfirmDialog
        open={confirm === "random"}
        title={t.admin.randomConfirmTitle}
        confirmLabel={t.admin.random}
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => void run(() => api(`${base}/pairings/random`, { method: "POST" }))}
      >
        {t.admin.randomConfirmBody}
      </ConfirmDialog>
      <ConfirmDialog
        open={confirm !== null && confirm !== "random"}
        title={t.admin.unpairTitle}
        confirmLabel={t.admin.unpair}
        busy={busy}
        onClose={() => setConfirm(null)}
        onConfirm={() => {
          if (confirm && confirm !== "random") void run(() => api(`${base}/pairings/${confirm.id}`, { method: "DELETE" }));
        }}
      >
        {confirm && confirm !== "random" ? t.admin.unpairBody(fullName(confirm.senior), fullName(confirm.junior)) : null}
      </ConfirmDialog>
    </>
  );
}
