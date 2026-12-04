"use client";

import { useState, type FormEvent } from "react";
import type { GrantListResponse, GrantView } from "@/lib/contracts/grants";
import type { JuniorOf, MemberView, PoolDetailResponse } from "@/lib/contracts/pools";
import { PoolGate } from "@/components/pool/PoolGate";
import { fullName } from "@/components/pool/MemberRow";
import { StackedAvatar } from "@/components/ui/Avatar";
import { Button, LinkButton } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, EmptyState, SelectField } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtDateTime } from "@/lib/client/format";
import { useResource } from "@/lib/client/useResource";

export default function ImpersonatePage() {
  return (
    <PoolGate>
      {(detail, poolId) =>
        detail.member.role === "SENIOR" ? (
          <Grants detail={detail} poolId={poolId} />
        ) : (
          <Card>
            <EmptyState title={t.imp.seniorOnly} />
          </Card>
        )
      }
    </PoolGate>
  );
}

function Grants({ detail: { member }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const grants = useResource<GrantListResponse>(`/api/pools/${poolId}/grants`, 15000);
  const list = grants.data?.grants ?? [];
  const sections = [
    { title: t.imp.incoming, rows: list.filter((g) => g.myPart === "GRANTER") },
    { title: t.imp.outgoing, rows: list.filter((g) => g.myPart === "IMPERSONATOR") },
  ];

  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{t.imp.title}</h1>
        <p className="mt-1 text-muted">{t.imp.subtitle}</p>
      </Card>
      <RequestForm poolId={poolId} myId={member.id} grants={list} onSent={grants.reload} />
      {grants.error ? <ErrorBanner>{grants.error.message}</ErrorBanner> : null}
      {sections.map(({ title, rows }) => (
        <Card key={title}>
          <h2 className="text-[22px] font-bold">{title}</h2>
          {grants.loading ? <Spinner label={t.common.loading} /> : null}
          {grants.data && rows.length === 0 ? <p className="text-muted">{t.imp.none}</p> : null}
          <ul className="divide-y divide-line">
            {rows.map((g) => <GrantRow key={g.id} grant={g} poolId={poolId} onChanged={grants.reload} />)}
          </ul>
        </Card>
      ))}
    </>
  );
}

/** Pick another พี่, then one of that พี่'s น้อง (wireframe "ขอปลอมตัว"). */
function RequestForm({ poolId, myId, grants, onSent }: { poolId: number; myId: number; grants: GrantView[]; onSent: () => Promise<void> }) {
  const seniors = useResource<{ members: MemberView[] }>(`/api/pools/${poolId}/members?role=SENIOR`);
  const [ownerId, setOwnerId] = useState("");
  const [pairingId, setPairingId] = useState("");
  const juniors = useResource<{ juniors: JuniorOf[] }>(ownerId ? `/api/pools/${poolId}/members/${ownerId}/juniors` : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentId, setSentId] = useState<number | null>(null);
  // "waiting for the owner" is only true while that request is still pending
  const waiting = grants.some((g) => g.id === sentId && g.status === "PENDING");
  const owners = seniors.data?.members.filter((m) => m.id !== myId) ?? [];
  const owner = owners.find((m) => String(m.id) === ownerId);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSentId(null);
    try {
      const res = await api<{ grant: GrantView }>(`/api/pools/${poolId}/grants`, { method: "POST", body: { pairingId: Number(pairingId) } });
      setSentId(res.grant.id);
      setPairingId("");
      await onSent();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.imp.requestTitle}</h2>
      <form onSubmit={submit} className="mt-3 flex flex-col gap-3">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="grid gap-3 md:grid-cols-2">
          <SelectField
            label={t.imp.pickOwner}
            value={ownerId}
            onChange={(e) => {
              setOwnerId(e.target.value);
              setPairingId("");
              setSentId(null);
            }}
          >
            <option value="">{t.imp.choose}</option>
            {owners.map((m) => (
              <option key={m.id} value={m.id}>
                {fullName(m)}
                {m.avatarName ? ` · ${m.avatarName}` : ""}
              </option>
            ))}
          </SelectField>
          <SelectField label={t.imp.pickJunior} value={pairingId} disabled={!ownerId} onChange={(e) => setPairingId(e.target.value)}>
            <option value="">{juniors.data?.juniors.length === 0 ? t.imp.noJunior : t.imp.choose}</option>
            {juniors.data?.juniors.map((j) => (
              <option key={j.pairingId} value={j.pairingId}>{fullName(j.junior)}</option>
            ))}
          </SelectField>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={busy} disabled={!pairingId}>{t.imp.send(owner?.nickname ?? "…")}</Button>
          {waiting ? <p role="status" className="font-semibold text-success">{t.imp.sent}</p> : null}
        </div>
      </form>
    </Card>
  );
}

function GrantRow({ grant: g, poolId, onChanged }: { grant: GrantView; poolId: number; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = g.myPart === "GRANTER";
  const avatarName = g.avatar.avatarName ?? t.chat.anonymousSenior;

  async function act(command: "accept" | "decline" | "end") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/grants/${g.id}/${command}`, { method: "POST" });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await onChanged();
      setBusy(false);
    }
  }

  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-3">
        <StackedAvatar back={{ name: g.impersonator.nickname, avatarKey: g.impersonator.photoKey }} front={{ name: avatarName, avatarKey: g.avatar.avatarKey }} />
        <div className="min-w-0 flex-1 leading-snug">
          <p className="font-semibold">{t.imp.line(fullName(g.impersonator), avatarName, fullName(g.junior))}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <Chip tone={g.status === "ACTIVE" ? "mask" : g.status === "PENDING" ? "tag" : "neutral"}>{g.status === "ENDED" && !g.acceptedAt ? t.imp.requestCancelled : t.imp.status[g.status]}</Chip>
            {g.status === "ACTIVE" && g.expiresAt ? t.imp.until(fmtDateTime(g.expiresAt)) : fmtDateTime(g.requestedAt)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && g.status === "PENDING" ? (
            <>
              <Button busy={busy} onClick={() => act("accept")}>{t.imp.accept}</Button>
              <Button variant="secondary" busy={busy} onClick={() => act("decline")}>{t.imp.decline}</Button>
            </>
          ) : null}
          {mine && g.status === "ACTIVE" ? <Button variant="danger" busy={busy} onClick={() => act("end")}>{t.imp.revoke}</Button> : null}
          {!mine && g.status === "ACTIVE" ? (
            <>
              {g.roomId ? <LinkButton href={`/pools/${poolId}/chat/${g.roomId}`}>{t.imp.openRoom}</LinkButton> : null}
              <Button variant="danger" busy={busy} onClick={() => act("end")}>{t.imp.stop}</Button>
            </>
          ) : null}
          {!mine && g.status === "PENDING" ? <Button variant="secondary" busy={busy} onClick={() => act("end")}>{t.imp.cancelRequest}</Button> : null}
        </div>
      </div>
      {error ? <div className="mt-2"><ErrorBanner>{error}</ErrorBanner></div> : null}
    </li>
  );
}
