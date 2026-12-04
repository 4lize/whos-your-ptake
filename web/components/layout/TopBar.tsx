"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BagIcon, ChatIcon, HomeIcon, KarmaIcon, LogoutIcon, WriteIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { Logo } from "./Logo";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import { useShell } from "@/lib/client/pool";

const navBase = "relative flex h-12 w-12 sm:w-16 items-center justify-center rounded-control text-ink transition-colors hover:bg-tint";

function NavItem({ href, label, active, children }: { href: string; label: string; active: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      aria-current={active ? "page" : undefined}
      className={`${navBase} ${active ? "bg-tint text-brand" : ""}`}
    >
      {children}
      {active ? <span aria-hidden="true" className="absolute inset-x-3 -bottom-2 h-1 rounded-full bg-brand" /> : null}
    </Link>
  );
}

export function TopBar() {
  const pathname = usePathname();
  const { poolId, current } = useShell();
  // Missions exist only for พี่ (the server hides them from everyone else anyway).
  const role = current.data?.member.role;
  const base = poolId ? `/pools/${poolId}` : null;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface shadow-card">
      <div className="mx-auto grid h-[72px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="justify-self-start">
          <Logo href="/" />
        </div>

        <nav aria-label={t.nav.mainNav} className="flex items-center gap-2">
          {base ? (
            <>
              <NavItem href={base} label={t.nav.home} active={pathname === base}>
                <HomeIcon size={28} />
              </NavItem>
              {role === "SENIOR" ? (
                <NavItem href={`${base}/missions`} label={t.nav.missions} active={pathname.startsWith(`${base}/missions`)}>
                  <BagIcon size={28} />
                </NavItem>
              ) : null}
              <NavItem href={`${base}/karma`} label={t.nav.karma} active={pathname.startsWith(`${base}/karma`)}>
                <KarmaIcon size={28} />
              </NavItem>
            </>
          ) : null}
        </nav>

        <div className="flex items-center gap-2 justify-self-end">
          {base ? (
            <Link
              href={`${base}/chat`}
              aria-label={t.nav.chat}
              title={t.nav.chat}
              className={`flex size-12 items-center justify-center rounded-full transition-colors hover:bg-tint ${
                pathname.startsWith(`${base}/chat`) ? "bg-tint text-brand" : "bg-page text-ink"
              }`}
            >
              <ChatIcon size={26} />
            </Link>
          ) : null}
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}

function ProfileMenu() {
  const { user, logout } = useSession();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) return null;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={t.nav.profileMenu}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="rounded-full ring-offset-2 transition hover:ring-2 hover:ring-tint"
      >
        <Avatar name={user.nickname} avatarKey={user.photoKey} size={48} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-14 w-64 rounded-card border border-line bg-surface p-2 shadow-float">
          <div className="px-3 py-2">
            <p className="font-semibold text-ink">{user.nickname}</p>
            <p className="text-sm text-muted">{user.realName}</p>
          </div>
          <hr className="my-1 border-line" />
          <Link
            href="/profile"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-base font-medium text-ink hover:bg-tint"
          >
            <WriteIcon size={20} />
            {t.nav.editProfile}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-base font-medium text-ink hover:bg-tint"
          >
            <LogoutIcon size={20} />
            {t.nav.logout}
          </button>
        </div>
      ) : null}
    </div>
  );
}
