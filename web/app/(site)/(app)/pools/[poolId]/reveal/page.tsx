"use client";

import { useState, type FormEvent } from "react";
import type { PoolDetailResponse } from "@/lib/contracts/pools";
import type { RevealResult } from "@/lib/contracts/reveal";
import { PoolGate } from "@/components/pool/PoolGate";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, EmptyState } from "@/components/ui/Extras";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtDateTime } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";
import { useResource } from "@/lib/client/useResource";

export default function RevealPage() {
  return (
    <PoolGate>
      {(detail, poolId) => (detail.pool.phase === "REVEALED" ? <Results poolId={poolId} /> : <NotYet detail={detail} poolId={poolId} />)}
    </PoolGate>
  );
}

function NotYet({ detail: { pool, member }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const { current } = useShell();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/pools/${poolId}/reveal`, { method: "POST", body: { confirmName: name } });
      await current.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{t.reveal.title}</h1>
        <p className="mt-1 text-lg text-muted">{t.reveal.notYet(fmtDateTime(pool.endAt))}</p>
      </Card>
      {member.isAdmin ? (
        <Card>
          <h2 className="text-[22px] font-bold">{t.reveal.adminTitle}</h2>
          <p className="text-danger">{t.reveal.adminWarn}</p>
          <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
            {error ? <ErrorBanner>{error}</ErrorBanner> : null}
            <TextField label={t.reveal.confirmLabel(pool.name)} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
            <Button type="submit" busy={busy} disabled={name.trim() !== pool.name} className="self-start">{t.reveal.submit}</Button>
          </form>
        </Card>
      ) : null}
    </>
  );
}

function Results({ poolId }: { poolId: number }) {
  const res = useResource<RevealResult>(`/api/pools/${poolId}/reveal`);
  const data = res.data;
  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{t.reveal.title}</h1>
        {data ? <p className="text-muted">{fmtDateTime(data.revealedAt)}</p> : null}
        {res.error ? <ErrorBanner>{res.error.message}</ErrorBanner> : null}
        {res.loading ? <Spinner label={t.common.loading} /> : null}
      </Card>
      {data ? (
        <>
          <Card>
            <h2 className="text-[22px] font-bold">{t.reveal.pairs}</h2>
            {data.pairs.length === 0 ? <EmptyState title={t.admin.noPairs} /> : null}
            <ul className="mt-2 grid gap-3 md:grid-cols-2">
              {data.pairs.map((p) => (
                <li key={p.pairingId} className="flex flex-col gap-3 rounded-control border border-line p-4">
                  <div className="flex items-center gap-3">
                    <StackedAvatar size={56} back={{ name: p.senior.nickname, avatarKey: p.senior.photoKey }} front={{ name: p.senior.avatarName ?? "?", avatarKey: p.senior.avatarKey }} />
                    <div className="min-w-0 leading-snug">
                      <p className="font-bold">{fullName(p.senior)}</p>
                      {p.senior.avatarName ? <p className="text-sm text-muted">{t.reveal.alias(p.senior.avatarName)}</p> : null}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <Avatar name={p.junior.nickname} avatarKey={p.junior.photoKey} size={40} />
                    <p>
                      <span className="text-muted">{t.reveal.junior}: </span>
                      <span className="font-semibold">{fullName(p.junior)}</span>
                    </p>
                  </div>
                  <div>
                    {p.guess ? (
                      <Chip tone={p.guess.correct ? "success" : "danger"}>{p.guess.correct ? t.reveal.guessRight : t.reveal.guessWrong(p.guess.guessed.nickname)}</Chip>
                    ) : (
                      <Chip>{t.reveal.noGuess}</Chip>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <h2 className="text-[22px] font-bold">{t.reveal.impersonations}</h2>
            {data.impersonations.length === 0 ? <p className="text-muted">{t.reveal.noImpersonation}</p> : null}
            <ul className="divide-y divide-line">
              {data.impersonations.map((i) => (
                <li key={`${i.roomId}-${i.impersonator.memberId}`} className="flex items-center gap-3 py-3">
                  <StackedAvatar back={{ name: i.impersonator.nickname, avatarKey: i.impersonator.photoKey }} front={{ name: i.owner.avatarName ?? "?", avatarKey: i.owner.avatarKey }} />
                  <p className="font-medium">{t.reveal.impLine(i.impersonator.nickname, i.owner.avatarName ?? i.owner.nickname, i.junior.nickname, i.messageCount)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </>
      ) : null}
    </>
  );
}
