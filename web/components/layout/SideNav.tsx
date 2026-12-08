"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { HouseIcon, InfoIcon, PlusIcon } from "@/components/icons";
import { PoolBadge } from "@/components/pool/PoolBadge";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";

function Item({ href, label, active, icon }: { href: string; label: string; active?: boolean; icon: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`flex shrink-0 items-center gap-[18px] whitespace-nowrap rounded-control py-1 pr-3 font-semibold transition-colors hover:bg-white/60 ${
        active ? "text-brand" : "text-ink"
      }`}
    >
      <span className={`inline-flex size-[50px] shrink-0 items-center justify-center rounded-full ${active ? "bg-brand text-white" : "bg-surface text-link shadow-card"}`}>
        {icon}
      </span>
      <span className="leading-tight">{label}</span>
    </Link>
  );
}

/**
 * Wireframe 001/004 left bar: Pool Info · Join More · Create Pool, a short rule, "My Pool" and my
 * houses as rounded squares. In no house yet → no Pool Info and no house list (FYI #1).
 */
export function SideNav() {
  const pathname = usePathname() ?? "";
  const { poolId, myPools } = useShell();
  const pools = myPools.data?.pools ?? [];

  return (
    <nav
      aria-label={t.nav.poolNav}
      className="-mx-4 flex gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:px-6 lg:sticky lg:top-[114px] lg:mx-0 lg:flex-col lg:gap-[14px] lg:self-start lg:overflow-visible lg:p-0"
    >
      {poolId ? <Item href={`/pools/${poolId}/info`} label={t.nav.houseInfo} active={pathname.startsWith(`/pools/${poolId}/info`)} icon={<InfoIcon size={26} />} /> : null}
      <Item href="/join" label={t.nav.joinMore} active={pathname === "/join"} icon={<PlusIcon size={26} />} />
      <Item href="/create" label={t.nav.createHouse} active={pathname === "/create"} icon={<HouseIcon size={24} />} />

      {pools.length > 0 ? (
        <section aria-labelledby="my-pools" className="hidden lg:block">
          <hr className="ml-[41px] mt-1 w-14 border-[#818181]" />
          <h2 id="my-pools" className="ml-[40px] mt-3 font-semibold text-ink">
            {t.nav.myHouses}
          </h2>
          <ul className="mt-2 flex flex-col gap-[14px]">
            {pools.map(({ pool }) => {
              const active = pool.id === poolId;
              return (
                <li key={pool.id}>
                  <Link
                    href={`/pools/${pool.id}`}
                    aria-current={active && pathname === `/pools/${pool.id}` ? "page" : undefined}
                    className={`ml-1.5 flex items-center gap-[18px] rounded-control py-0.5 pr-3 font-semibold transition-colors hover:bg-white/60 ${active ? "text-brand" : "text-ink"}`}
                  >
                    <PoolBadge name={pool.name} size={50} selected={active} />
                    <span className="min-w-0 truncate">{pool.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}
    </nav>
  );
}
