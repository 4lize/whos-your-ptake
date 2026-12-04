"use client";

import { useId, type InputHTMLAttributes, type ReactNode } from "react";

type FieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id"> & {
  label: string;
  hint?: string;
  error?: string;
  /** Extra control on the right inside the input (e.g. show/hide password). */
  trailing?: ReactNode;
};

/** Label + input + hint + error, wired together for screen readers. */
export function TextField({ label, hint, error, trailing, className = "", ...rest }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold text-ink">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={[hintId, errId].filter(Boolean).join(" ") || undefined}
          {...rest}
          className={`min-h-11 w-full rounded-control border bg-surface px-4 py-2 text-base text-ink placeholder:text-muted/70 disabled:bg-page disabled:text-muted ${
            error ? "border-danger" : "border-line hover:border-grey"
          } ${trailing ? "pr-12" : ""} ${className}`}
        />
        {trailing ? <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div> : null}
      </div>
      {hint && !error ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errId} role="alert" className="text-sm font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
