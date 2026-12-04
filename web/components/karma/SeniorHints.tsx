"use client";

import { useState, type FormEvent } from "react";
import type { HintsResponse, SeniorHint } from "@/lib/contracts/hints";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, TextAreaField } from "@/components/ui/Extras";
import { fullName } from "@/components/pool/MemberRow";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

/** พี่: write two hints for each of my น้อง. */
export function SeniorHints({ poolId, revealed }: { poolId: number; revealed: boolean }) {
  const res = useResource<HintsResponse>(`/api/pools/${poolId}/hints`);
  const data = res.data?.role === "SENIOR" ? res.data : null;
  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.karma.writeHints}</h2>
      <p className="text-muted">{t.karma.writeHintsHelp}</p>
      {res.error ? <ErrorBanner>{res.error.message}</ErrorBanner> : null}
      {res.loading ? <Spinner label={t.common.loading} /> : null}
      {data && data.juniors.length === 0 ? <p className="mt-2 text-muted">{t.karma.noPartner}</p> : null}
      {data?.juniors.map((j) => (
        <section key={j.pairingId} className="mt-4 border-t border-line pt-4">
          <h3 className="font-bold">
            {fullName(j.junior)} <span className="font-normal text-muted">· {t.karma.juniorScore(j.score)}</span>
          </h3>
          <div className="mt-2 grid gap-4 md:grid-cols-2">
            {j.hints.map((h) => <HintForm key={h.level} pairingId={j.pairingId} hint={h} readOnly={revealed} onSaved={res.reload} />)}
          </div>
        </section>
      ))}
    </Card>
  );
}

function HintForm({ pairingId, hint, readOnly, onSaved }: { pairingId: number; hint: SeniorHint; readOnly: boolean; onSaved: () => Promise<void> }) {
  const [body, setBody] = useState(hint.body ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/pairings/${pairingId}/hints/${hint.level}`, { method: "PUT", body: { body } });
      setSaved(true);
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <TextAreaField
        label={`${t.karma.hintLevel(hint.level)} (${t.karma.hintLocked(hint.threshold)})`}
        value={body}
        onChange={(e) => {
          setBody(e.target.value);
          setSaved(false);
        }}
        maxLength={500}
        disabled={readOnly}
      />
      <div className="flex flex-wrap items-center gap-3">
        {!readOnly ? <Button type="submit" variant="secondary" busy={busy} disabled={!body.trim()}>{t.karma.saveHint}</Button> : null}
        {saved ? <span role="status" className="font-semibold text-success">{t.karma.saved}</span> : null}
        {hint.unlocked ? <Chip tone="success">{t.karma.unlocked}</Chip> : null}
      </div>
    </form>
  );
}
