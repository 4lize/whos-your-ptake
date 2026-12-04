"use client";

import { createContext, useContext, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { MyPoolItem, PoolDetailResponse } from "@/lib/contracts/pools";
import { useResource } from "./useResource";

/** "/pools/12/chat" → 12 (the house we are in), otherwise null. */
export function poolIdFromPath(pathname: string): number | null {
  const m = pathname.match(/^\/pools\/(\d+)(?:\/|$)/);
  return m ? Number(m[1]) : null;
}

type Resource<T> = ReturnType<typeof useResource<T>>;
type ShellData = {
  poolId: number | null;
  /** GET /api/pools/:poolId: the house plus MY role in it (what the menus depend on). */
  current: Resource<PoolDetailResponse>;
  /** GET /api/pools: every house I am in. */
  myPools: Resource<{ pools: MyPoolItem[] }>;
};

const ShellContext = createContext<ShellData | null>(null);

export function ShellDataProvider({ children }: { children: ReactNode }) {
  const poolId = poolIdFromPath(usePathname());
  const current = useResource<PoolDetailResponse>(poolId ? `/api/pools/${poolId}` : null);
  const myPools = useResource<{ pools: MyPoolItem[] }>("/api/pools");
  return <ShellContext.Provider value={{ poolId, current, myPools }}>{children}</ShellContext.Provider>;
}

export function useShell(): ShellData {
  const ctx = useContext(ShellContext);
  if (!ctx) throw new Error("useShell must be used inside <ShellDataProvider>");
  return ctx;
}
