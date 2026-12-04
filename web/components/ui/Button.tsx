import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "md" | "lg";

const base =
  "inline-flex items-center justify-center gap-2 rounded-full font-semibold leading-tight transition-colors " +
  "disabled:bg-grey disabled:text-muted disabled:border-grey disabled:hover:bg-grey";

const variants: Record<Variant, string> = {
  primary: "bg-brand text-white border border-brand hover:bg-brand-hover hover:border-brand-hover",
  secondary: "bg-surface text-link border border-line hover:bg-tint",
  danger: "bg-surface text-danger border border-danger hover:bg-danger-bg",
  ghost: "bg-transparent text-link border border-transparent hover:bg-tint",
};

const sizes: Record<Size, string> = {
  md: "min-h-10 px-5 py-2 text-base",
  lg: "min-h-12 px-6 py-3 text-lg",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`.trim();
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: Size;
  busy?: boolean;
  block?: boolean;
};

export function Button({ variant = "primary", size = "md", busy, block, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={buttonClass(variant, size, `${block ? "w-full" : ""} ${className}`)}
    >
      {children}
    </button>
  );
}

/** A link that looks like a button. */
export function LinkButton({
  href,
  variant = "primary",
  size = "md",
  className = "",
  children,
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/** Round icon-only button (needs an accessible label). */
export function IconButton({
  label,
  active,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={`inline-flex size-11 items-center justify-center rounded-full text-ink transition-colors hover:bg-tint ${
        active ? "bg-tint text-brand" : ""
      } ${className}`}
    >
      {children}
    </button>
  );
}
