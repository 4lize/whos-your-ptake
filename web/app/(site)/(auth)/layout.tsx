"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Logo } from "@/components/layout/Logo";
import { Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";

/** Frame for login / register: slim white bar + a centred card. Already logged in → go home. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === "in") router.replace("/");
  }, [status, router]);

  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-surface shadow-card">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center px-4 sm:px-6">
          <Logo href="/login" />
        </div>
      </header>
      <main className="mx-auto flex max-w-[1440px] justify-center px-4 py-10 sm:px-6 sm:py-14">
        {status === "loading" || status === "in" ? (
          <Spinner label={t.common.loading} />
        ) : (
          <div className="w-full max-w-[520px]">{children}</div>
        )}
      </main>
    </div>
  );
}
