"use client";

import type { ReactNode } from "react";
import { TopBar } from "./TopBar";
import { SideNav } from "./SideNav";

/**
 * The signed-in frame: white top bar, left house menu, centre content, (spare) right column.
 * Same 3-column idea as the wireframe; the right column collapses away on narrower screens.
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen">
      <TopBar />
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[260px_minmax(0,1fr)_260px]">
        <SideNav />
        <main id="main" className="flex min-w-0 flex-col gap-6">
          {children}
        </main>
        <aside aria-hidden="true" className="hidden xl:block" />
      </div>
    </div>
  );
}
