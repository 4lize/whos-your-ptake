"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ShellDataProvider } from "@/lib/client/pool";
import { TopBar } from "./TopBar";
import { SideNav } from "./SideNav";

/**
 * The signed-in frame: white top bar, left house menu, centre content, (spare) right column.
 * Chat and impersonation pages bring their own left list (as in the wireframe), so they get full width.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const wide = /^\/pools\/\d+\/(chat|impersonate)(\/|$)/.test(usePathname());
  return (
    <ShellDataProvider>
      <div className="min-h-screen">
        <TopBar />
        {wide ? (
          <main id="main" className="mx-auto flex max-w-[1280px] flex-col gap-6 px-4 py-6 sm:px-6">
            {children}
          </main>
        ) : (
          <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_260px]">
            <SideNav />
            <main id="main" className="flex min-w-0 flex-col gap-6">
              {children}
            </main>
            <aside aria-hidden="true" className="hidden xl:block" />
          </div>
        )}
      </div>
    </ShellDataProvider>
  );
}
