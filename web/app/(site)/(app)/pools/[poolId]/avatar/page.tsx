"use client";

import { useState, type FormEvent } from "react";
import { setAvatarSchema, type PoolDetailResponse } from "@/lib/contracts/pools";
import { PoolGate } from "@/components/pool/PoolGate";
import { Avatar } from "@/components/ui/Avatar";
import { Button, LinkButton } from "@/components/ui/Button";
import { PresetPicker } from "@/components/ui/PresetPicker";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { avatarPresets } from "@/lib/client/avatars";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";

export default function AvatarPage() {
  return <PoolGate>{(detail, poolId) => <AvatarSetup key={poolId} detail={detail} poolId={poolId} />}</PoolGate>;
}

function AvatarSetup({ detail: { pool, member }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const { current } = useShell();
  const [name, setName] = useState(member.avatarName ?? "");
  const [key, setKey] = useState<string>(member.avatarKey ?? avatarPresets[0].key);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const locked = pool.phase !== "UPCOMING";

  if (member.role !== "SENIOR") {
    return (
      <Card>
        <EmptyState title={t.avatar.seniorOnly} />
      </Card>
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = setAvatarSchema.safeParse({ avatarName: name, avatarKey: key });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      await api(`/api/pools/${poolId}/members/me`, { method: "PATCH", body: parsed.data });
      await current.reload();
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h1 className="text-[28px] font-bold leading-tight">{t.avatar.title}</h1>
      <p className="mt-1 text-muted">{t.avatar.subtitle}</p>
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        {locked ? <p className="rounded-control bg-page px-4 py-3 font-medium text-muted">{t.avatar.locked}</p> : null}
        <div className="flex items-center gap-4">
          <Avatar name={name || "?"} avatarKey={key} size={96} />
          <div className="flex-1">
            <TextField label={t.avatar.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={t.avatar.namePlaceholder} maxLength={40} disabled={locked} />
          </div>
        </div>
        <PresetPicker legend={t.avatar.picture} name="avatarKey" presets={avatarPresets} value={key} onChange={(k) => k && setKey(k)} disabled={locked} />
        <div className="flex flex-wrap items-center gap-3">
          {!locked ? <Button type="submit" busy={busy}>{t.avatar.save}</Button> : null}
          <LinkButton href={`/pools/${poolId}`} variant="secondary">{t.hub.enter}</LinkButton>
          {saved ? <p role="status" className="font-semibold text-success">{t.avatar.saved}</p> : null}
        </div>
      </form>
    </Card>
  );
}
