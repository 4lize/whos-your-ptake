"use client";

import { useState, type FormEvent } from "react";
import type { GetGuessResponse } from "@/lib/contracts/guess";
import type { HintsResponse } from "@/lib/contracts/hints";
import type { MemberView } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, Meter, SelectField } from "@/components/ui/Extras";
import { fullName } from "@/components/pool/MemberRow";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";

/** น้อง: the two hints. A locked hint's text is never sent by the server, so there is nothing to hide here. */
export function HintCards({ poolId }: { poolId: number }) {
  const res = useResource<HintsResponse>(`/api/pools/${poolId}/hints`);
  const data = res.data?.role === "JUNIOR" ? res.data : null;
  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.karma.hints}</h2>
      {res.error ? <ErrorBanner>{res.error.message}</ErrorBanner> : null}
      {res.loading ? <Spinner label={t.common.loading} /> : null}
      {data && data.hints.length === 0 ? <p className="text-muted">{t.karma.noPartner}</p> : null}
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {data?.hints.map((h) => (
          <li key={h.level} className={`rounded-control border p-4 ${h.unlocked ? "border-brand bg-tint" : "border-line bg-page"}`}>
            <p className="font-bold">{t.karma.hintLevel(h.level)}</p>
            {h.body ? (
              <p className="mt-1 whitespace-pre-wrap break-words">{h.body}</p>
            ) : (
              <>
                <p className="mt-1 text-muted">{h.unlocked ? t.karma.hintNotWritten : t.karma.hintLocked(h.threshold)}</p>
                {!h.unlocked ? (
                  <div className="mt-2">
                    <Meter max={h.threshold} value={data.score} label={t.karma.hintLevel(h.level)} />
                  </div>
                ) : null}
              </>
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function GuessCard({ poolId, revealed }: { poolId: number; revealed: boolean }) {
  const guess = useResource<GetGuessResponse>(`/api/pools/${poolId}/guess`);
  const seniors = useResource<{ members: MemberView[] }>(`/api/pools/${poolId}/members?role=SENIOR`);
  const [pick, setPick] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const current = guess.data?.guess;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/pools/${poolId}/guess`, { method: "PUT", body: { seniorId: Number(pick) } });
      await guess.reload();
      setPick("");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.karma.guess}</h2>
      <p className="text-muted">{t.karma.guessHelp}</p>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      {current ? (
        <p className="mt-3 flex flex-wrap items-center gap-2 font-semibold">
          {t.karma.guessed(fullName(current.senior))}
          {guess.data?.correct === true ? <Chip tone="success">{t.karma.correct}</Chip> : null}
          {guess.data?.correct === false ? <Chip tone="danger">{t.karma.wrong}</Chip> : null}
        </p>
      ) : null}
      {!revealed ? (
        <form onSubmit={submit} className="mt-3 grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <SelectField label={t.karma.pickSenior} value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">{t.karma.pickSenior}</option>
            {seniors.data?.members.map((m) => (
              <option key={m.id} value={m.id}>{fullName(m)}</option>
            ))}
          </SelectField>
          <Button type="submit" busy={busy} disabled={!pick}>{t.karma.guessSubmit}</Button>
        </form>
      ) : null}
    </Card>
  );
}
