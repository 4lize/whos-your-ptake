"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { MyPoolItem, PoolDetailResponse } from "@/lib/contracts/pools";
import { useResource } from "./useResource";

/** "/pools/12/rooms" → 12 (the house in the address), otherwise null. */
export function poolIdFromPath(pathname: string): number | null {
  const m = pathname.match(/^\/pools\/(\d+)(?:\/|$)/);
  return m ? Number(m[1]) : null;
}

const LAST_POOL = "wyp.lastPool";

function readLastPool(): number | null {
  try {
    const v = Number(window.localStorage.getItem(LAST_POOL));
    return Number.isInteger(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

type Resource<T> = ReturnType<typeof useResource<T>>;
type ShellData = {
  /**
   * The house the menus point at: the one in the address, else the last one opened, else my first
   * house; null = I am in no house yet (wireframe: "Pool Info" and "My Pool" are then hidden).
   */
  poolId: number | null;
  /** True when poolId comes from the address (a house page), false on /join, /profile … */
  inPoolRoute: boolean;
  /** GET /api/pools/:poolId: the house plus MY role in it (what the menus depend on). */
  current: Resource<PoolDetailResponse>;
  /** GET /api/pools: every house I am in. */
  myPools: Resource<{ pools: MyPoolItem[] }>;
};

const ShellContext = createContext<ShellData | null>(null);

export function ShellDataProvider({ children }: { children: ReactNode }) {
  const routePool = poolIdFromPath(usePathname() ?? "");
  const myPools = useResource<{ pools: MyPoolItem[] }>("/api/pools");
  // The shell only mounts on the client (the app layout waits for the session first).
  const [stored, setStored] = useState(readLastPool);
  // Remember the house in the address (React's "adjust state while rendering" pattern).
  if (routePool && routePool !== stored) setStored(routePool);
  const pools = myPools.data?.pools;
  const remembered = stored && pools?.some((p) => p.pool.id === stored) ? stored : null;
  const poolId = routePool ?? remembered ?? pools?.[0]?.pool.id ?? null;
  const current = useResource<PoolDetailResponse>(poolId ? `/api/pools/${poolId}` : null);

  useEffect(() => {
    if (!routePool) return;
    try {
      window.localStorage.setItem(LAST_POOL, String(routePool));
    } catch {
      /* private mode: the first house is used instead */
    }
  }, [routePool]);

  return (
    <ShellContext.Provider value={{ poolId, inPoolRoute: routePool !== null, current, myPools }}>{children}</ShellContext.Provider>
  );
}

export function useShell(): ShellData {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellDataProvider>");
  return ctx;
}
