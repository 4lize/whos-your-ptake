"use client";

import { useState, type ReactNode } from "react";
import type { MemberView, PoolView } from "@/lib/contracts/pools";
import type { PairingTable, PairingView } from "@/lib/contracts/pairings";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Extras";
import { AdminToggle } from "./AdminToggle";
import { fullName } from "./MemberRow";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";
import { useResource } from "@/lib/client/useResource";

/** One พี่ can look after several น้อง: group the flat list by พี่. */
function bySenior(pairings: PairingView[]) {
  const map = new Map<number, { senior: MemberView; rows: PairingView[] }>();
  for (const p of pairings) {
    const g = map.get(p.senior.id) ?? { senior: p.senior, rows: [] };
    g.rows.push(p);
    map.set(p.senior.id, g);
  }
  return [...map.values()];
}

function Person({ m, trailing }: { m: MemberView; trailing?: ReactNode }) {
  return (
    <div className="flex min-h-[62px] items-center gap-[18px]">
      <Avatar name={m.nickname} avatarKey={m.photoKey} size={50} />
      <span className="min-w-0 flex-1 font-semibold leading-snug">
        {fullName(m)}
        {m.isAdmin ? <span className="block text-sm font-medium text-link">{t.role.admin}</span> : null}
      </span>
      {trailing}
    </div>
  );
}

const box = "w-full rounded-[20px] bg-page px-4 py-3 sm:px-[14px]";

/**
 * Wireframe 004 below the house form: "สุ่มจับคู่ใหม่", the pairs (พี่ | น้อง), ผู้สังเกตการณ์ (never
 * drawn in a random pairing, FYI #13) and ยังไม่จับคู่ (พี่ | น้อง). An unpaired น้อง can be paired by
 * hand from its row; a pair can be split. Admin flags sit on พี่ and observer rows.
 */
export function PairingBoard({ pool, poolId }: { pool: PoolView; poolId: number }) {
  const base = `/api/pools/${poolId}`;
  const { current } = useShell();
  const table = useResource<PairingTable>(`${base}/pairings`);
  const members = useResource<{ members: MemberView[] }>(`${base}/members`);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<"random" | PairingView | null>(null);
  const revealed = pool.phase === "REVEALED";
  const all = members.data?.members ?? [];
  const seniors = all.filter((m) => m.role === "SENIOR");
  const observers = all.filter((m) => m.role === "OBSERVER");
  const reload = () => Promise.all([table.reload(), members.reload(), current.reload()]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await reload();
      setBusy(false);
      setConfirm(null);
    }
  }

  const flag = (m: MemberView) => (m.role !== "JUNIOR" ? <AdminToggle member={m} poolId={poolId} onChanged={reload} /> : null);
  const pairTo = (junior: MemberView) =>
    revealed || seniors.length === 0 ? null : (
      <select
        aria-label={`${t.houseForm.pairWith} ${fullName(junior)}`}
        value=""
        disabled={busy}
        onChange={(e) => {
          const seniorId = Number(e.target.value);
          if (seniorId) void run(() => api(`${base}/pairings`, { method: "POST", body: { seniorId, juniorId: junior.id } }));
        }}
        className="max-w-40 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-link"
      >
        <option value="">{t.houseForm.pairWith}</option>
        {seniors.map((s) => (
          <option key={s.id} value={s.id}>{s.nickname}</option>
        ))}
      </select>
    );

  return (
    <section aria-labelledby="pairs-title" className="flex w-full max-w-[636px] flex-col items-center gap-4">
      <h2 id="pairs-title" className="sr-only">{t.houseForm.pairs}</h2>
      <Button variant="secondary" disabled={pool.phase !== "UPCOMING" || busy} onClick={() => setConfirm("random")}>
        {t.houseForm.random}
      </Button>
      {pool.phase !== "UPCOMING" ? <p className="-mt-2 text-sm text-muted">{t.admin.randomLocked}</p> : null}
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {table.error ? <ErrorBanner>{table.error.message}</ErrorBanner> : null}
      {table.loading || members.loading ? <Spinner label={t.common.loading} /> : null}

      <div className="grid w-full grid-cols-2 px-6 text-center text-lg" aria-hidden="true">
        <span>{t.role.SENIOR}</span>
        <span>{t.role.JUNIOR}</span>
      </div>
      <ul className={`${box} divide-y divide-ink/70`}>
        {table.data && table.data.pairings.length === 0 ? <li className="py-4 text-center text-muted">{t.admin.noPairs}</li> : null}
        {bySenior(table.data?.pairings ?? []).map(({ senior, rows }) => (
          <li key={senior.id} className="grid gap-x-6 py-1 sm:grid-cols-2">
            <Person m={senior} trailing={flag(senior)} />
            <ul>
              {rows.map((p) => (
                <li key={p.id}>
                  <Person
                    m={p.junior}
                    trailing={
                      revealed ? null : (
                        <button
                          type="button"
                          onClick={() => setConfirm(p)}
                          aria-label={`${t.admin.unpair} ${fullName(p.junior)}`}
                          className="rounded-full px-2 py-1 text-sm font-semibold text-danger hover:bg-danger-bg"
                        >
                          {t.admin.unpair}
                        </button>
                      )
                    }
                  />
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>

      <h3 className="mt-4 text-lg">{t.admin.observers}</h3>
      <ul className={`${box} grid gap-x-6 sm:grid-cols-2`}>
        {observers.length === 0 ? <li className="py-4 text-center text-muted sm:col-span-2">{t.house.nobody}</li> : null}
        {observers.map((m) => (
          <li key={m.id}>
            <Person m={m} trailing={flag(m)} />
          </li>
        ))}
      </ul>

      <h3 className="mt-4 text-lg">{t.houseForm.unpaired}</h3>
      <div className={`${box} grid gap-x-6 sm:grid-cols-2 sm:divide-x sm:divide-ink/70`}>
        <ul aria-label={t.admin.unpairedSeniors}>
          {table.data?.unpairedSeniors.length === 0 ? <li className="py-4 text-center text-muted">{t.house.nobody}</li> : null}
          {table.data?.unpairedSeniors.map((m) => (
            <li key={m.id}>
              <Person m={m} trailing={flag(m)} />
            </li>
          ))}
        </ul>
        <ul aria-label={t.admin.unpairedJuniors} className="sm:pl-6">
          {table.data?.unpairedJuniors.length === 0 ? <li className="py-4 text-center text-muted">{t.house.nobody}</li> : null}
          {table.data?.unpairedJuniors.map((m) => (
            <li key={m.id}>
              <Person m={m} trailing={pairTo(m)} />
            </li>
          ))}
        </ul>
      </div>

      <ConfirmDialog
        open={confirm === "random"}
        title={t.admin.randomConfirmTitle}
        confirmLabel={t.houseForm.random}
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
    </section>
  );
}
