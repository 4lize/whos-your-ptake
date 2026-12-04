import type { ReactNode } from "react";

/**
 * The white card of frames 015/017/021/022: a header row (round picture + name), then a centred title,
 * the fields in a 416 px column and a 326 px pill button.
 */
export function AuthCard({ head, title, children }: { head: ReactNode; title?: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="w-full max-w-[610px] rounded-[24px] bg-surface px-6 pb-10 pt-6 shadow-card">
      <div className="flex items-center gap-[18px]">{head}</div>
      {title ? <h1 className="mt-7 text-center text-xl font-bold">{title}</h1> : null}
      {children}
    </section>
  );
}

/** Compact field per the wireframe: label on top, grey bar below. */
export function WireField({
  label,
  error,
  hint,
  trailing,
  ...rest
}: React.InputHTMLAttributes<HTMLInputElement> & { label: string; error?: string; hint?: string; trailing?: ReactNode }) {
  const id = rest.id ?? rest.name;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-err` : hint ? `${id}-hint` : undefined}
          className={`min-h-10 w-full rounded-control border bg-page px-3 py-1.5 ${error ? "border-danger" : "border-transparent"} ${trailing ? "pr-10" : ""}`}
          {...rest}
        />
        {trailing ? <span className="absolute inset-y-0 right-1 flex items-center">{trailing}</span> : null}
      </div>
      {hint && !error ? <p id={`${id}-hint`} className="text-xs text-muted">{hint}</p> : null}
      {error ? <p id={`${id}-err`} role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
    </div>
  );
}
