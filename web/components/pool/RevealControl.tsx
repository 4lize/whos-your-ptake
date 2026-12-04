"use client";

import { useState, type FormEvent } from "react";
import type { PoolView } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtDateTime, toLocalInput } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";

/**
 * The admin's reveal switch, inside house settings (design-todo F: no separate reveal page).
 * Before reveal: type the house name, then เฉลยเลย. After: ยกเลิกการเฉลย (owner 17:00), which needs a
 * new end time when the old one has passed (the server answers END_REQUIRED otherwise).
 */
export function RevealControl({ pool, poolId }: { pool: PoolView; poolId: number }) {
  const { current, myPools } = useShell();
  const revealed = pool.phase === "REVEALED";
  const [endPassed] = useState(() => new Date(pool.endAt).getTime() <= Date.now());
  const [name, setName] = useState("");
  const [endAt, setEndAt] = useState(() => toLocalInput(new Date(Date.now() + 7 * 24 * 3600_000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(path: string, body: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "POST", body });
      setName("");
      await Promise.all([current.reload(), myPools.reload()]);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function reveal(e: FormEvent) {
    e.preventDefault();
    void run(`/api/pools/${poolId}/reveal`, { confirmName: name });
  }

  function undo(e: FormEvent) {
    e.preventDefault();
    const d = new Date(endAt);
    void run(`/api/pools/${poolId}/unreveal`, endPassed ? { endAt: Number.isNaN(d.getTime()) ? endAt : d.toISOString() } : {});
  }

  return (
    <section aria-labelledby="reveal-h" className="mx-auto mt-12 w-full max-w-[574px] border-t border-line pt-8">
      <h2 id="reveal-h" className="text-center text-[17px] font-bold">{t.reveal.section}</h2>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      {revealed ? (
        <form onSubmit={undo} className="mt-3 flex flex-col gap-3">
          <p className="text-center font-semibold text-success">{t.reveal.doneAt(fmtDateTime(pool.revealedAt ?? pool.endAt))}</p>
          <p className="text-sm text-muted">{t.reveal.undoHelp}</p>
          {endPassed ? (
            <TextField label={t.reveal.undoEnd} type="datetime-local" value={endAt} onChange={(e) => setEndAt(e.target.value)} required />
          ) : null}
          <Button type="submit" variant="secondary" busy={busy} className="self-center">{t.reveal.undo}</Button>
        </form>
      ) : (
        <form onSubmit={reveal} className="mt-3 flex flex-col gap-3">
          <p className="text-center text-muted">{t.reveal.notYet(fmtDateTime(pool.endAt))}</p>
          <p className="text-sm text-danger">{t.reveal.adminWarn}</p>
          <TextField label={t.reveal.confirmLabel(pool.name)} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <Button type="submit" variant="danger" busy={busy} disabled={name.trim() !== pool.name} className="self-center">{t.reveal.submit}</Button>
        </form>
      )}
    </section>
  );
}
