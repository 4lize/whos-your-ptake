import Link from "next/link";
import { t } from "@/lib/client/copy";

/** Our own wordmark: a blue rounded tile with "พ" + the site name. (Nothing borrowed from any other brand.) */
export function Logo({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} className="flex items-center gap-3 rounded-control" aria-label={t.brand.name}>
      <span
        aria-hidden="true"
        className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl bg-brand text-xl font-bold text-white"
      >
        พ
      </span>
      {compact ? null : <span className="hidden text-lg font-bold text-ink md:inline">{t.brand.name}</span>}
    </Link>
  );
}
