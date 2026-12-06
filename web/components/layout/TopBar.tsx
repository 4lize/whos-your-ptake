"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BagFilledIcon,
  BagIcon,
  ChatDotsIcon,
  HouseFilledIcon,
  HouseIcon,
  KarmaFilledIcon,
  KarmaIcon,
} from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import { useShell } from "@/lib/client/pool";
import { photoOf } from "@/lib/client/images";

/**
 * Wireframe 001/003: an empty left, three tabs in the middle (house = feed, bag = missions,
 * document-with-ribbon = karma), the chat button and my picture on the right.
 * The active tab gets a tinted tab background and the filled variant of its Figma icon.
 */
function Tab({ href, label, active, icon, activeIcon }: { href: string; label: string; active: boolean; icon: ReactNode; activeIcon: ReactNode }) {
  return (
    <Link
      href={href}
      aria-label={label}
      title={label}
      aria-current={active ? "page" : undefined}
      className={`flex h-[62px] w-[62px] items-center justify-center self-end rounded-t-[14px] transition-colors sm:w-[78px] ${
        active ? "bg-tint text-brand" : "text-ink hover:bg-page"
      }`}
    >
      {active ? activeIcon : icon}
    </Link>
  );
}

export function TopBar() {
  const pathname = usePathname() ?? "";
  const { poolId } = useShell();
  const base = poolId ? `/pools/${poolId}` : null;
  const feedActive = base ? pathname === base : pathname === "/";
  const href = (sub: string) => (base ? `${base}${sub}` : "/");

  return (
    <header className="sticky top-0 z-30 bg-surface shadow-card">
      <div className="mx-auto grid h-[78px] max-w-[1440px] grid-cols-[1fr_auto_1fr] items-stretch gap-2 px-3 sm:px-6">
        <div aria-hidden="true" />

        <nav aria-label={t.nav.mainNav} className="flex items-end gap-2 sm:gap-6">
          <Tab href={href("")} label={t.nav.home} active={feedActive} icon={<HouseIcon size={38} />} activeIcon={<HouseFilledIcon size={38} />} />
          <Tab
            href={href("/missions")}
            label={t.nav.missions}
            active={!!base && pathname.startsWith(`${base}/missions`)}
            icon={<BagIcon size={38} />}
            activeIcon={<BagFilledIcon size={38} />}
          />
          <Tab
            href={href("/karma")}
            label={t.nav.karma}
            active={!!base && pathname.startsWith(`${base}/karma`)}
            icon={<KarmaIcon size={38} />}
            activeIcon={<KarmaFilledIcon size={38} />}
          />
        </nav>

        <div className="flex items-center gap-3 justify-self-end sm:gap-8">
          <Link
            href={href("/rooms")}
            aria-label={t.nav.chat}
            title={t.nav.chat}
            className={`flex size-[60px] items-center justify-center rounded-full transition-colors ${
              base && pathname.startsWith(`${base}/rooms`) ? "bg-brand text-white" : "bg-tint text-ink hover:bg-[#cfe6f3]"
            }`}
          >
            <ChatDotsIcon size={40} />
          </Link>
          <ProfileMenu />
        </div>
      </div>
    </header>
  );
}

/** Wireframe note #3: the picture opens Logout · Repassword · real profile / per-house avatar settings. */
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
  const item = "flex w-full items-center rounded-control px-4 py-2.5 text-left text-base font-medium text-ink hover:bg-tint";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={t.nav.profileMenu}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
        className="block rounded-full ring-offset-2 transition hover:ring-2 hover:ring-tint"
      >
        <Avatar name={user.nickname} avatarKey={user.photoKey} url={photoOf(user)} size={60} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-[68px] w-64 rounded-card border border-line bg-surface p-2 shadow-float">
          <div className="flex items-center gap-3 px-4 py-2">
            <Avatar name={user.nickname} avatarKey={user.photoKey} url={photoOf(user)} size={40} />
            <div className="min-w-0 leading-snug">
              <p className="truncate font-semibold text-ink">{user.realName}</p>
              <p className="truncate text-sm text-muted">{user.nickname}</p>
            </div>
          </div>
          <hr className="my-1 border-line" />
          <Link href="/profile" role="menuitem" onClick={() => setOpen(false)} className={item}>
            {t.nav.editProfile}
          </Link>
          <Link href="/profile/password" role="menuitem" onClick={() => setOpen(false)} className={item}>
            {t.nav.changePassword}
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
            className={`${item} text-danger`}
          >
            {t.nav.logout}
          </button>
        </div>
      ) : null}
    </div>
  );
}
