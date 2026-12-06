"use client";

import type { ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ShellDataProvider } from "@/lib/client/pool";
import { TopBar } from "./TopBar";
import { SideNav } from "./SideNav";

/**
 * The signed-in frame of wireframe 001/003: white top bar, left bar (house menu + my houses),
 * content from x≈335. The chat page brings its own left list (frame 005), so it gets full width.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const wide = /^\/pools\/\d+\/rooms(\/|$)/.test(usePathname() ?? "");
  return (
    <ShellDataProvider>
      <div className="min-h-screen">
        <TopBar />
        {wide ? (
          <main id="main" className="mx-auto flex max-w-[1280px] flex-col gap-6 px-4 pt-4 sm:px-6 md:pl-0 md:pr-9 md:pt-7">
            {children}
          </main>
        ) : (
          <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 pb-10 pt-9 sm:px-[22px] lg:grid-cols-[290px_minmax(0,1fr)] lg:gap-[23px]">
            <SideNav />
            <main id="main" className="flex min-w-0 max-w-[860px] flex-col gap-9">
              {children}
            </main>
          </div>
        )}
      </div>
    </ShellDataProvider>
  );
}
