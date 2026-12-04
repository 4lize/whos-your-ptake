"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { InfoIcon, PlusIcon, UsersIcon } from "@/components/icons";
import { t } from "@/lib/client/copy";
import { poolIdFromPath } from "./TopBar";

function Item({ href, label, active, icon }: { href: string; label: string; active?: boolean; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-control px-3 py-2.5 font-semibold transition-colors hover:bg-tint ${
        active ? "bg-tint text-brand" : "text-ink"
      }`}
    >
      <span className={`inline-flex size-10 items-center justify-center rounded-full ${active ? "bg-brand text-white" : "bg-surface text-link"}`}>
        {icon}
      </span>
      {label}
    </Link>
  );
}

/** Left column. F1 = the fixed items; F2 fills the "my houses" list from GET /api/pools. */
export function SideNav() {
  const pathname = usePathname();
  const poolId = poolIdFromPath(pathname);

  return (
    <nav aria-label={t.nav.poolNav} className="flex flex-col gap-1 lg:sticky lg:top-24 lg:self-start">
      {poolId ? (
        <Item href={`/pools/${poolId}/info`} label={t.nav.houseInfo} active={pathname.startsWith(`/pools/${poolId}/info`)} icon={<InfoIcon size={22} />} />
      ) : null}
      <Item href="/" label={t.nav.myHouses} active={pathname === "/"} icon={<UsersIcon size={22} />} />
      <Item href="/?join=1" label={t.nav.joinMore} icon={<PlusIcon size={22} />} />
    </nav>
  );
}
