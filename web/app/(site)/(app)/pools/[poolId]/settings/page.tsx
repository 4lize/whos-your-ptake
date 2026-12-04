"use client";

import { useState, type FormEvent } from "react";
import { updatePoolSchema, type PoolView, type UpdatePoolInput, type UpdatePoolResponse } from "@/lib/contracts/pools";
import { PoolGate } from "@/components/pool/PoolGate";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { ConfirmDialog, EmptyState, TextAreaField } from "@/components/ui/Extras";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { toLocalInput } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";

export default function SettingsPage() {
  return (
    <PoolGate>
      {({ pool, member }, poolId) =>
        member.isAdmin ? (
          <Settings key={poolId} pool={pool} poolId={poolId} />
        ) : (
          <Card>
            <EmptyState title={t.admin.adminOnly} />
          </Card>
        )
      }
    </PoolGate>
  );
}

type Notice = { kind: "saved" } | { kind: "error"; message: string } | null;

/** Keeps the result message while the form below is rebuilt from fresh server values. */
function Settings({ pool, poolId }: { pool: PoolView; poolId: number }) {
  const [notice, setNotice] = useState<Notice>(null);
  return (
    <Card>
      <h1 className="text-[28px] font-bold leading-tight">{t.settings.title}</h1>
      <SettingsForm
        key={[pool.name, pool.description, pool.startAt, pool.endAt, pool.phase].join("|")}
        pool={pool}
        poolId={poolId}
        notice={notice}
        setNotice={setNotice}
      />
    </Card>
  );
}

const fields = (p: PoolView) => ({
  name: p.name,
  description: p.description,
  startAt: toLocalInput(new Date(p.startAt)),
  endAt: toLocalInput(new Date(p.endAt)),
});

const toIso = (v: string) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toISOString();
};

/**
 * Only what the user edited. The date boxes drop seconds, so an untouched date must not be sent
 * (the server would read it as a change).
 */
function changes(form: ReturnType<typeof fields>, pool: PoolView): UpdatePoolInput {
  const before = fields(pool);
  const patch: UpdatePoolInput = {};
  if (form.name.trim() !== pool.name) patch.name = form.name.trim();
  if (form.description.trim() !== pool.description) patch.description = form.description.trim();
  if (form.startAt !== before.startAt) patch.startAt = toIso(form.startAt);
  if (form.endAt !== before.endAt) patch.endAt = toIso(form.endAt);
  return patch;
}

function SettingsForm({ pool, poolId, notice, setNotice }: { pool: PoolView; poolId: number; notice: Notice; setNotice: (n: Notice) => void }) {
  const { current, myPools } = useShell();
  const [form, setForm] = useState(() => fields(pool));
  const [busy, setBusy] = useState(false);
  const [startNow, setStartNow] = useState<UpdatePoolInput | null>(null);
  const dirty = Object.keys(changes(form, pool)).length > 0;
  const revealed = pool.phase === "REVEALED";
  const started = pool.phase !== "UPCOMING";

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setNotice(null);
  };

  async function send(body: UpdatePoolInput) {
    setBusy(true);
    setNotice(null);
    try {
      await api<UpdatePoolResponse>(`/api/pools/${poolId}`, { method: "PATCH", body });
      setNotice({ kind: "saved" });
    } catch (err) {
      setNotice({ kind: "error", message: errorMessage(err) });
    }
    // Also after an error: "the house changed, reload" must show the new values.
    await Promise.all([current.reload(), myPools.reload()]);
    setBusy(false);
    setStartNow(null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = updatePoolSchema.safeParse(changes(form, pool));
    if (!parsed.success) return setNotice({ kind: "error", message: parsed.error.issues[0].message });
    // Moving the start into the past begins the activity at once and cannot be undone: ask first.
    if (parsed.data.startAt && new Date(parsed.data.startAt).getTime() <= Date.now()) return setStartNow(parsed.data);
    void send(parsed.data);
  }

  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
      {notice?.kind === "error" ? <ErrorBanner>{notice.message}</ErrorBanner> : null}
      <TextField label={t.hub.name} value={form.name} onChange={set("name")} maxLength={100} />
      <TextAreaField label={t.settings.description} value={form.description} onChange={set("description")} maxLength={500} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t.hub.startAt}
          type="datetime-local"
          value={form.startAt}
          onChange={set("startAt")}
          disabled={started}
          hint={revealed ? t.settings.datesLocked : started ? t.settings.startLocked : t.settings.startHint}
        />
        <TextField
          label={t.hub.endAt}
          type="datetime-local"
          value={form.endAt}
          onChange={set("endAt")}
          disabled={revealed}
          hint={revealed ? t.settings.datesLocked : t.settings.endHint}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" busy={busy} disabled={!dirty}>{t.common.save}</Button>
        <p role="status" className="font-semibold text-success">{notice?.kind === "saved" ? t.settings.saved : ""}</p>
      </div>
      <ConfirmDialog
        open={startNow !== null}
        title={t.settings.startNowTitle}
        confirmLabel={t.settings.startNowConfirm}
        busy={busy}
        onClose={() => setStartNow(null)}
        onConfirm={() => startNow && void send(startNow)}
      >
        {t.settings.startNowBody}
      </ConfirmDialog>
    </form>
  );
}
