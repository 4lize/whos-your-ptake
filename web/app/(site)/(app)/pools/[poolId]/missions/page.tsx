"use client";

import { useState } from "react";
import type { MissionView } from "@/lib/contracts/missions";
import { PoolGate } from "@/components/pool/PoolGate";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, ConfirmDialog, EmptyState } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtWhen } from "@/lib/client/format";
import { useResource } from "@/lib/client/useResource";

const views = ["open", "asked", "taken"] as const;
type View = (typeof views)[number];

export default function MissionsPage() {
  return (
    <PoolGate>
      {({ member }, poolId) =>
        member.role === "SENIOR" ? (
          <Missions poolId={poolId} />
        ) : (
          <Card>
            <EmptyState title={t.mission.seniorOnly} />
          </Card>
        )
      }
    </PoolGate>
  );
}

function Missions({ poolId }: { poolId: number }) {
  const [view, setView] = useState<View>("open");
  const list = useResource<{ missions: MissionView[] }>(`/api/pools/${poolId}/missions?view=${view}`, 15000);

  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{t.mission.title}</h1>
        <p className="text-muted">{t.mission.subtitle}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          {views.map((v) => (
            <Button key={v} variant={v === view ? "primary" : "secondary"} aria-pressed={v === view} onClick={() => setView(v)}>
              {t.mission.tabs[v]}
            </Button>
          ))}
        </div>
      </Card>
      {list.error ? <ErrorBanner>{list.error.message}</ErrorBanner> : null}
      {list.loading ? <Spinner label={t.common.loading} /> : null}
      {list.data?.missions.length === 0 ? (
        <Card>
          <EmptyState title={t.mission.empty} />
        </Card>
      ) : null}
      {list.data?.missions.map((m) => <MissionCard key={m.id} mission={m} onChanged={list.reload} />)}
    </>
  );
}

/** Which buttons show depends on the mission's state and my part in it; the server checks again. */
function MissionCard({ mission: m, onChanged }: { mission: MissionView; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const live = m.status !== "CONFIRMED" && m.status !== "CANCELLED";

  async function act(command: "interest" | "accept" | "submit" | "confirm" | "cancel", body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/missions/${m.id}/${command}`, { method: "POST", body });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await onChanged();
      setBusy(false);
      setConfirmCancel(false);
    }
  }

  return (
    <Card as="article">
      <div className="flex flex-wrap items-center gap-2">
        <Chip tone="tag">{t.mission.tags[m.tag].short}</Chip>
        <Chip tone={m.status === "CONFIRMED" ? "success" : m.status === "CANCELLED" ? "danger" : "brand"}>{t.mission.status[m.status]}</Chip>
        <time dateTime={m.createdAt} className="ml-auto text-sm text-muted">{fmtWhen(m.createdAt)}</time>
      </div>
      <h2 className="mt-2 text-lg font-bold">{m.title}</h2>
      <p className="whitespace-pre-wrap break-words">{m.body}</p>
      <p className="mt-2 text-sm text-muted">
        {t.mission.askedBy(fullName(m.owner))}
        {m.doer ? ` · ${t.mission.doneBy(fullName(m.doer))}` : ""}
        {m.status === "OPEN" ? ` · ${t.mission.count(m.interestCount)}` : ""}
      </p>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}

      {m.isOwner && m.status === "OPEN" && m.candidates?.length ? (
        <ul className="mt-3 divide-y divide-line rounded-control border border-line px-3">
          {m.candidates.map((c) => (
            <li key={c.memberId} className="flex items-center gap-3 py-2">
              <Avatar name={c.nickname} avatarKey={c.photoKey} size={36} />
              <span className="min-w-0 flex-1 font-semibold">{fullName(c)}</span>
              <Button busy={busy} onClick={() => act("accept", { doerId: c.memberId })}>{t.mission.pick}</Button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {!m.isOwner && m.status === "OPEN" ? (
          m.iAmInterested ? (
            <p className="font-semibold text-link">{t.mission.interested}</p>
          ) : (
            <Button busy={busy} onClick={() => act("interest")}>{t.mission.interest}</Button>
          )
        ) : null}
        {m.isDoer && m.status === "ACCEPTED" ? <Button busy={busy} onClick={() => act("submit")}>{t.mission.submit}</Button> : null}
        {m.isOwner && m.status === "SUBMITTED" ? <Button busy={busy} onClick={() => act("confirm")}>{t.mission.confirm}</Button> : null}
        {live && (m.isOwner || m.isDoer) ? (
          <Button variant="danger" onClick={() => setConfirmCancel(true)}>{t.mission.cancel}</Button>
        ) : null}
      </div>

      <ConfirmDialog open={confirmCancel} title={`${t.mission.cancel}?`} confirmLabel={t.mission.cancel} busy={busy} onClose={() => setConfirmCancel(false)} onConfirm={() => void act("cancel")}>
        {t.mission.cancelBody}
      </ConfirmDialog>
    </Card>
  );
}
