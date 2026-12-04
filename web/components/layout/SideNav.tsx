"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { EyeIcon, HomeIcon, InfoIcon, MaskIcon, PlusIcon, UsersIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";

function Item({ href, label, active, icon }: { href: string; label: string; active?: boolean; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-control px-3 py-2 font-semibold transition-colors hover:bg-tint ${
        active ? "bg-tint text-brand" : "text-ink"
      }`}
    >
      <span className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full ${active ? "bg-brand text-white" : "bg-surface text-link"}`}>
        {icon}
      </span>
      <span className="min-w-0 leading-tight">{label}</span>
    </Link>
  );
}

/** Left column: menu of the current house (depends on my role) and the list of my houses. */
export function SideNav() {
  const pathname = usePathname();
  const { poolId, current, myPools } = useShell();
  const detail = current.data;
  const base = poolId ? `/pools/${poolId}` : null;
  const is = (path: string) => pathname.startsWith(path);

  return (
    <nav aria-label={t.nav.poolNav} className="flex flex-col gap-1 lg:sticky lg:top-24 lg:self-start">
      {base && detail ? (
        <>
          <p className="px-3 pb-1 text-lg font-bold">{detail.pool.name}</p>
          <Item href={`${base}/info`} label={t.nav.houseInfo} active={is(`${base}/info`)} icon={<InfoIcon size={22} />} />
          {detail.member.isAdmin ? (
            <Item href={`${base}/admin`} label={t.nav.managePairs} active={is(`${base}/admin`)} icon={<UsersIcon size={22} />} />
          ) : null}
          {detail.member.role === "SENIOR" ? (
            <>
              <Item href={`${base}/avatar`} label={t.nav.setAvatar} active={is(`${base}/avatar`)} icon={<Avatar name={detail.member.avatarName ?? "?"} avatarKey={detail.member.avatarKey} size={40} />} />
              <Item href={`${base}/impersonate`} label={t.nav.impersonate} active={is(`${base}/impersonate`)} icon={<MaskIcon size={22} />} />
            </>
          ) : null}
          <Item href={`${base}/reveal`} label={t.nav.reveal} active={is(`${base}/reveal`)} icon={<EyeIcon size={22} />} />
          <hr className="my-2 border-line" />
        </>
      ) : null}

      <Item href="/" label={t.nav.myHouses} active={pathname === "/"} icon={<HomeIcon size={22} />} />
      {myPools.data?.pools
        .filter(({ pool }) => pool.id !== poolId)
        .slice(0, 6)
        .map(({ pool }) => (
          <Link key={pool.id} href={`/pools/${pool.id}`} className="truncate rounded-control py-1.5 pl-16 pr-3 text-muted hover:bg-tint hover:text-ink">
            {pool.name}
          </Link>
        ))}
      <Item href="/?join=1" label={t.nav.joinMore} icon={<PlusIcon size={22} />} />
      <Item href="/?create=1" label={t.nav.createHouse} icon={<PlusIcon size={22} />} />
    </nav>
  );
}
