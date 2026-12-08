"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  createPoolSchema,
  updatePoolSchema,
  type CreatePoolResponse,
  type JoinCodes,
  type PoolView,
  type UpdatePoolInput,
  type UpdatePoolResponse,
} from "@/lib/contracts/pools";
import { WriteIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Extras";
import { PoolBadge } from "./PoolBadge";
import { CodeRows } from "./JoinCodeCard";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { toLocalInput } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";

type Fields = { name: string; description: string; startDate: string; startTime: string; endDate: string; endTime: string };

function split(d: Date) {
  const [date, time] = toLocalInput(d).split("T");
  return { date, time };
}

function fieldsOf(pool: PoolView | null): Fields {
  const start = pool ? new Date(pool.startAt) : (() => {
    const d = new Date(Date.now() + 24 * 3600_000);
    d.setHours(8, 0, 0, 0);
    return d;
  })();
  const end = pool ? new Date(pool.endAt) : new Date(start.getTime() + 30 * 24 * 3600_000);
  const s = split(start);
  const e = split(end);
  return { name: pool?.name ?? "", description: pool?.description ?? "", startDate: s.date, startTime: s.time, endDate: e.date, endTime: e.time };
}

const iso = (date: string, time: string) => {
  const d = new Date(`${date}T${time || "00:00"}`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
};

/** Only what changed (an untouched date must not be sent: the boxes drop seconds). */
function changes(f: Fields, pool: PoolView): UpdatePoolInput {
  const before = fieldsOf(pool);
  const patch: UpdatePoolInput = {};
  if (f.name.trim() !== pool.name) patch.name = f.name.trim();
  if (f.description.trim() !== pool.description) patch.description = f.description.trim();
  if (f.startDate !== before.startDate || f.startTime !== before.startTime) patch.startAt = iso(f.startDate, f.startTime);
  if (f.endDate !== before.endDate || f.endTime !== before.endTime) patch.endAt = iso(f.endDate, f.endTime);
  return patch;
}

const pillInput = "rounded-control bg-page px-3 py-2 text-base disabled:text-muted";

/** Wireframe 004 date row: a date pill, a time pill and the pencil (which opens the date picker). */
function DateRow({ label, date, time, onDate, onTime, disabled, hint }: {
  label: string; date: string; time: string; onDate: (v: string) => void; onTime: (v: string) => void; disabled?: boolean; hint?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2" disabled={disabled}>
      <legend className="mb-2 text-lg">{label}</legend>
      <div className="flex items-center gap-2">
        <input ref={ref} type="date" aria-label={`${label} ${t.houseForm.date}`} value={date} onChange={(e) => onDate(e.target.value)} className={`${pillInput} w-[150px]`} />
        <input type="time" aria-label={`${label} ${t.houseForm.time}`} value={time} onChange={(e) => onTime(e.target.value)} className={`${pillInput} w-[104px]`} />
        {!disabled ? (
          <button
            type="button"
            aria-label={`${t.houseForm.editDate} ${label}`}
            onClick={() => {
              ref.current?.focus();
              try {
                ref.current?.showPicker();
              } catch {
                /* older browsers: focus is enough */
              }
            }}
            className="rounded-full p-1.5 text-ink hover:bg-tint hover:text-brand"
          >
            <WriteIcon size={22} />
          </button>
        ) : null}
      </div>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
    </fieldset>
  );
}

/**
 * The house card of wireframe 004 ("แอดมินสร้างห้อง"): picture + name, the two join codes, start /
 * end, description, save. Used to create a house (no codes yet) and in the house settings.
 */
export function HouseForm({ pool, poolId, codes, children }: { pool: PoolView | null; poolId?: number; codes?: JoinCodes; children?: ReactNode }) {
  const router = useRouter();
  const { current, myPools } = useShell();
  const [f, setF] = useState(() => fieldsOf(pool));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [startNow, setStartNow] = useState<UpdatePoolInput | null>(null);
  const creating = pool === null;
  const started = !!pool && pool.phase !== "UPCOMING";
  const revealed = pool?.phase === "REVEALED";
  const dirty = creating || Object.keys(changes(f, pool)).length > 0;
  const set = (k: keyof Fields) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setSaved(false);
  };

  async function create() {
    const parsed = createPoolSchema.safeParse({
      name: f.name,
      description: f.description,
      startAt: iso(f.startDate, f.startTime),
      endAt: iso(f.endDate, f.endTime),
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    try {
      const res = await api<CreatePoolResponse>("/api/pools", { method: "POST", body: parsed.data });
      await myPools.reload();
      router.push(`/pools/${res.pool.id}/settings`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  async function send(body: UpdatePoolInput) {
    setBusy(true);
    setError(null);
    try {
      await api<UpdatePoolResponse>(`/api/pools/${poolId}`, { method: "PATCH", body });
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err));
    }
    await Promise.all([current.reload(), myPools.reload()]);
    setBusy(false);
    setStartNow(null);
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (creating) return void create();
    const parsed = updatePoolSchema.safeParse(changes(f, pool));
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (parsed.data.startAt && new Date(parsed.data.startAt).getTime() <= Date.now()) return setStartNow(parsed.data);
    void send(parsed.data);
  }

  return (
    <div className="flex flex-col items-center gap-8">
    <form onSubmit={submit} noValidate className="flex w-full flex-col items-center gap-8">
      <label className="flex items-center gap-[18px]">
        <PoolBadge name={f.name || "?"} size={50} />
        <span className="sr-only">{t.hub.name}</span>
        <input
          value={f.name}
          onChange={(e) => set("name")(e.target.value)}
          maxLength={100}
          placeholder={t.houseForm.namePlaceholder}
          autoFocus={creating}
          className="w-64 rounded-control border border-transparent bg-transparent px-2 py-1 text-xl font-bold hover:border-line focus:border-line"
        />
      </label>

      <section aria-labelledby="codes-title" className="flex flex-col items-center gap-2">
        <h2 id="codes-title" className="text-lg">{t.houseForm.codesTitle}</h2>
        {codes && poolId ? <CodeRows codes={codes} poolId={poolId} /> : <p className="text-muted">{t.houseForm.codesAfterCreate}</p>}
      </section>

      <div className="grid w-full max-w-[640px] gap-6 sm:grid-cols-2">
        <DateRow
          label={t.houseForm.start}
          date={f.startDate}
          time={f.startTime}
          onDate={set("startDate")}
          onTime={set("startTime")}
          disabled={started}
          hint={revealed ? t.settings.datesLocked : started ? t.settings.startLocked : creating ? undefined : t.settings.startHint}
        />
        <DateRow
          label={t.houseForm.end}
          date={f.endDate}
          time={f.endTime}
          onDate={set("endDate")}
          onTime={set("endTime")}
          disabled={revealed}
          hint={revealed ? t.settings.datesLocked : t.settings.endHint}
        />
      </div>

      <label className="flex w-full max-w-[640px] flex-col gap-2">
        <span className="text-lg">{t.houseForm.description}</span>
        <textarea
          value={f.description}
          onChange={(e) => set("description")(e.target.value)}
          maxLength={500}
          rows={2}
          className="rounded-control bg-page px-4 py-2.5 text-base"
        />
      </label>

      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <div className="flex flex-col items-center gap-2">
        <Button type="submit" busy={busy} disabled={!dirty} className="min-w-[213px]">
          {creating ? t.houseForm.create : t.houseForm.save}
        </Button>
        <p role="status" className="font-semibold text-success">{saved ? t.settings.saved : ""}</p>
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
    {children}
    </div>
  );
}
