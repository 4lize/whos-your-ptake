import type { ReactNode } from "react";
import { AlertIcon } from "@/components/icons";

export function ErrorBanner({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-control bg-danger-bg px-4 py-3 text-danger">
      <AlertIcon size={20} className="mt-0.5 shrink-0" />
      <p className="text-base font-medium">{children}</p>
    </div>
  );
}

export function Spinner({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-3 text-muted">
      <span className="size-5 animate-spin rounded-full border-2 border-grey border-t-brand" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

/** White rounded card, the basic building block of every page. */
export function Card({ children, className = "", as: Tag = "section" }: { children: ReactNode; className?: string; as?: "section" | "div" | "article" }) {
  return <Tag className={`rounded-card bg-surface p-6 shadow-card ${className}`}>{children}</Tag>;
}
