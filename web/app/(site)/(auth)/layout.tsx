"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { InfoIcon, PlusIcon } from "@/components/icons";
import { Logo } from "@/components/layout/Logo";
import { Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";

/**
 * Frames 015/017: the same frame as the app (white top bar, left bar with Pool Info / Join More, the card at
 * x≈356). Logged out the left items only show where they will be (they need an account, so they are not links).
 * Already logged in → go home.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "in") router.replace("/");
  }, [status, router]);

  return (
    <div className="min-h-screen">
      <header className="bg-surface shadow-card">
        <div className="mx-auto flex h-[78px] max-w-[1440px] items-center px-4 sm:px-6">
          <Logo href="/login" />
        </div>
      </header>
      <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 pb-10 pt-9 sm:px-[22px] lg:grid-cols-[290px_minmax(0,1fr)] lg:gap-[23px]">
        <ul aria-hidden="true" className="hidden flex-col gap-5 pl-3 text-muted lg:flex">
          {[
            { icon: <InfoIcon size={26} />, label: t.nav.houseInfo },
            { icon: <PlusIcon size={26} />, label: t.nav.joinMore },
          ].map((it) => (
            <li key={it.label} className="flex items-center gap-[18px] font-semibold">
              <span className="flex size-[50px] items-center justify-center rounded-full bg-surface shadow-card">{it.icon}</span>
              {it.label}
            </li>
          ))}
        </ul>
        <main id="main" className="flex min-w-0 max-w-[860px] flex-col">
          {status === "loading" || status === "in" ? <Spinner label={t.common.loading} /> : children}
        </main>
      </div>
    </div>
  );
}
