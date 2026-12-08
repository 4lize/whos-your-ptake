"use client";

import { useEffect, useId, useRef, useState, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import { t } from "@/lib/client/copy";
import { Button } from "./Button";

const control = "w-full rounded-control border border-line bg-surface px-4 py-2 text-base text-ink hover:border-grey";

export function SelectField({ label, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string }) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold text-ink">{label}</label>
      <select id={id} {...rest} className={`min-h-11 ${control}`}>{children}</select>
    </div>
  );
}

export function TextAreaField({ label, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string }) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="font-semibold text-ink">{label}</label>
      <textarea id={id} rows={3} {...rest} className={control} />
    </div>
  );
}

const tones = {
  brand: "bg-tint text-link",
  neutral: "bg-page text-muted",
  success: "bg-success-bg text-success",
  mask: "bg-mask-bg text-mask-fg",
  tag: "bg-tag-bg text-tag-fg",
  danger: "bg-danger-bg text-danger",
};

export function Chip({ tone = "neutral", children }: { tone?: keyof typeof tones; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-3 py-0.5 text-sm font-semibold ${tones[tone]}`}>{children}</span>;
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <p className="text-lg font-semibold text-ink">{title}</p>
      {children ? <div className="max-w-md text-muted">{children}</div> : null}
    </div>
  );
}

export function CopyButton({ value, what }: { value: string; what: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      aria-label={`${t.common.copy} ${what}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked: the code is on screen, the user can select it.
        }
      }}
    >
      <span aria-live="polite">{copied ? t.common.copied : t.common.copy}</span>
    </Button>
  );
}

/** "Are you sure?" built on the native <dialog> (focus trap and Esc come free). */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  busy,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  /** Red confirm button for something that cannot be undone. */
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(28rem,92vw)] rounded-card bg-surface p-6 text-ink shadow-float backdrop:bg-ink/40">
      <h2 className="text-[22px] font-bold">{title}</h2>
      <div className="mt-2 text-muted">{children}</div>
      <div className="mt-5 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>{t.common.back}</Button>
        <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}

/** Progress bar in the theme colour (the native <progress> keeps the browser's own green). */
export function Meter({ value, max, label }: { value: number; max: number; label: string }) {
  const now = Math.min(value, max);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={now} className="h-2 w-full overflow-hidden rounded-full bg-grey/60">
      <div className="h-full rounded-full bg-brand" style={{ width: `${max ? (now / max) * 100 : 0}%` }} />
    </div>
  );
}
