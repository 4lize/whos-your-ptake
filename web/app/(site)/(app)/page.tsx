"use client";

import Link from "next/link";
import { Suspense, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPoolSchema, joinPoolSchema, type CreatePoolResponse, type JoinPoolResponse } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Chip, EmptyState, TextAreaField } from "@/components/ui/Extras";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtDateTime, toLocalInput } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";
import { useSession } from "@/lib/client/session";

/** My houses: list, join with a code, create. `?join=1` / `?create=1` open a form from the side menu. */
export default function HubPage() {
  return (
    <Suspense fallback={<Spinner label={t.common.loading} />}>
      <Hub />
    </Suspense>
  );
}

function Hub() {
  const { user } = useSession();
  const { myPools } = useShell();
  const params = useSearchParams();
  const router = useRouter();
  const open = params.has("create") ? "create" : params.has("join") ? "join" : null;
  const toggle = (next: "join" | "create") => router.replace(open === next ? "/" : `/?${next}=1`, { scroll: false });
  const pools = myPools.data?.pools;

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold leading-tight">{t.hub.title}</h1>
          <p className="mt-1 text-muted">{user ? t.hub.greeting(user.nickname) : null}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => toggle("join")} aria-expanded={open === "join"}>{t.hub.joinTitle}</Button>
          <Button variant="secondary" onClick={() => toggle("create")} aria-expanded={open === "create"}>{t.hub.createTitle}</Button>
        </div>
      </Card>

      {open === "join" ? <JoinForm /> : null}
      {open === "create" ? <CreateForm /> : null}

      {myPools.error ? <ErrorBanner>{myPools.error.message}</ErrorBanner> : null}
      {myPools.loading ? <Spinner label={t.common.loading} /> : null}
      {pools && pools.length === 0 ? (
        <Card>
          <EmptyState title={t.hub.emptyTitle}>{t.hub.emptyBody}</EmptyState>
        </Card>
      ) : null}
      <ul className="grid gap-4 sm:grid-cols-2">
        {pools?.map(({ pool, member }) => (
          <li key={pool.id}>
            <Link href={`/pools/${pool.id}`} className="block h-full rounded-card bg-surface p-5 shadow-card transition hover:ring-2 hover:ring-brand">
              <div className="flex flex-wrap gap-2">
                <Chip tone={pool.phase === "RUNNING" ? "success" : "neutral"}>{t.phase[pool.phase]}</Chip>
                <Chip tone="brand">{t.role[member.role]}</Chip>
                {member.isAdmin ? <Chip tone="tag">{t.role.admin}</Chip> : null}
              </div>
              <h2 className="mt-3 text-[22px] font-bold leading-snug">{pool.name}</h2>
              {pool.description ? <p className="mt-1 line-clamp-2 text-muted">{pool.description}</p> : null}
              <p className="mt-3 text-sm text-muted">
                {t.house.starts} {fmtDateTime(pool.startAt)}
                <br />
                {t.house.ends} {fmtDateTime(pool.endAt)}
              </p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}

function JoinForm() {
  const router = useRouter();
  const { myPools } = useShell();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = joinPoolSchema.safeParse({ code });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      const res = await api<JoinPoolResponse>("/api/pools/join", { method: "POST", body: parsed.data });
      await myPools.reload();
      router.push(res.needsAvatar ? `/pools/${res.pool.id}/avatar` : `/pools/${res.pool.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.hub.joinTitle}</h2>
      <p className="text-muted">{t.hub.joinHint}</p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <TextField label={t.hub.codeLabel} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD-EFGH" autoComplete="off" autoFocus />
        <Button type="submit" busy={busy} className="self-start">{t.hub.joinSubmit}</Button>
      </form>
    </Card>
  );
}

function CreateForm() {
  const router = useRouter();
  const { myPools } = useShell();
  const [form, setForm] = useState(() => {
    const start = new Date(Date.now() + 24 * 3600_000);
    start.setMinutes(0, 0, 0);
    return { name: "", description: "", startAt: toLocalInput(start), endAt: toLocalInput(new Date(start.getTime() + 30 * 24 * 3600_000)) };
  });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const iso = (v: string) => (v ? new Date(v).toISOString() : "");
    const parsed = createPoolSchema.safeParse({ ...form, startAt: iso(form.startAt), endAt: iso(form.endAt) });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      const res = await api<CreatePoolResponse>("/api/pools", { method: "POST", body: parsed.data });
      await myPools.reload();
      router.push(`/pools/${res.pool.id}/avatar`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.hub.createTitle}</h2>
      <p className="text-muted">{t.hub.createHint}</p>
      <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <TextField label={t.hub.name} value={form.name} onChange={set("name")} maxLength={100} autoFocus />
        <TextAreaField label={t.hub.description} value={form.description} onChange={set("description")} maxLength={500} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t.hub.startAt} type="datetime-local" value={form.startAt} onChange={set("startAt")} />
          <TextField label={t.hub.endAt} type="datetime-local" value={form.endAt} onChange={set("endAt")} />
        </div>
        <Button type="submit" busy={busy} className="self-start">{t.hub.createSubmit}</Button>
      </form>
    </Card>
  );
}
