"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { MemberView, PoolDetailResponse } from "@/lib/contracts/pools";
import { DotsIcon } from "@/components/icons";
import { KickMember } from "@/components/pool/KickMember";
import { PoolGate } from "@/components/pool/PoolGate";
import { RevealPairs } from "@/components/pool/RevealPairs";
import { SelfMove } from "@/components/pool/SelfMove";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Extras";
import { api, ClientApiError, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtDateTime } from "@/lib/client/format";
import { isIdle, type LeftFlag, type MeExtras, type MoveBox, type PoolAdmin, type PoolExtras } from "@/lib/client/members";
import { useShell } from "@/lib/client/pool";
import { useResource } from "@/lib/client/useResource";
import { photoOf } from "@/lib/client/images";

export default function InfoPage() {
  return <PoolGate>{(detail, poolId) => <Info detail={detail} poolId={poolId} />}</PoolGate>;
}

/** A name in the lists: picture + name, opens that person's profile (FYI #30). */
function Person({ m, poolId }: { m: MemberView; poolId: number }) {
  return (
    <Link
      href={`/pools/${poolId}/members/${m.id}`}
      title={t.profile.view(m.nickname)}
      className="-mx-2 flex min-h-[69px] items-center gap-[18px] rounded-control px-2 hover:bg-tint"
    >
      <Avatar name={m.nickname} avatarKey={m.photoKey} url={photoOf(m)} size={50} />
      <span className="min-w-0 font-semibold leading-snug">
        {fullName(m)}
        {m.isMe ? <span className="text-link"> · {t.house.you}</span> : null}
      </span>
    </Link>
  );
}

/** Someone who left or was removed: a darkened card, with no link because their profile is gone. */
function LeftPerson({ m }: { m: MemberView }) {
  return (
    <div className="-mx-2 my-1 flex min-h-[69px] items-center gap-[18px] rounded-control bg-ink/70 px-2 text-white">
      <span className="shrink-0 opacity-40">
        <Avatar name={m.nickname} avatarKey={m.photoKey} url={photoOf(m)} size={50} />
      </span>
      <span className="min-w-0 py-1 leading-snug">
        <span className="block font-semibold">{fullName(m)}</span>
        <span className="block text-sm">
          {t.poolInfo.leftHouse}
          {m.isAdmin ? ` · ${t.poolInfo.moderator}` : ""}
        </span>
      </span>
    </div>
  );
}

/**
 * Pool Info (wireframe 003): one card. Top row: name · start · end · description · moderator ·
 * "•••". Then พี่เทค | น้องเทค in two columns with a line between, and ผู้สังเกตการณ์ below. People who
 * left stay at the bottom of their column, darkened (owner 2026-12-05).
 */
function Info({ detail, poolId }: { detail: PoolDetailResponse & PoolExtras; poolId: number }) {
  const { pool, member } = detail;
  const members = useResource<{ members: (MemberView & LeftFlag)[] }>(`/api/pools/${poolId}/members?includeLeft=true`);
  const everyone = members.data?.members ?? [];
  const list = everyone.filter((m) => !m.left);
  /** One column: the members first, then whoever left. */
  const of = (role: MemberView["role"]) => [...list, ...everyone.filter((m) => m.left)].filter((m) => m.role === role);
  const row = (m: MemberView & LeftFlag) => (m.left ? <LeftPerson m={m} /> : <Person m={m} poolId={poolId} />);
  // The server's own list keeps an admin who left after the end; the member list does not.
  const admins: PoolAdmin[] =
    detail.admins ?? list.filter((m) => m.isAdmin).map((m) => ({ memberId: m.id, realName: m.realName, nickname: m.nickname, photoKey: m.photoKey, photoUrl: photoOf(m), left: false }));
  const { current } = useShell();
  const [moved, setMoved] = useState("");

  async function onMoved(to: MoveBox) {
    await Promise.all([current.reload(), members.reload()]);
    setMoved(to === "OBSERVER" ? t.selfMove.observerDone : t.selfMove.unpairedDone);
  }

  async function onKicked(nickname: string) {
    await Promise.all([current.reload(), members.reload()]);
    setMoved(t.board.kicked(nickname));
  }

  return (
    <article className="w-full rounded-[24px] bg-surface px-5 pb-14 pt-8 shadow-card sm:px-11">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-2 lg:flex-nowrap">
        <h1 className="shrink-0 text-xl font-bold">{pool.name}</h1>
        <p className="shrink-0">
          <span className="text-muted">{t.poolInfo.starts}</span> {fmtDateTime(pool.startAt)}
        </p>
        <p className="shrink-0">
          <span className="text-muted">{t.poolInfo.ends}</span> {fmtDateTime(pool.endAt)}
        </p>
        {pool.description ? (
          <p title={pool.description} className="min-w-0 basis-full text-muted lg:flex-1 lg:basis-auto lg:truncate">
            {pool.description}
          </p>
        ) : (
          <span className="flex-1" />
        )}
        {admins.length > 0 ? (
          <ul aria-label={t.poolInfo.moderator} title={t.poolInfo.moderator} className="flex shrink-0 flex-wrap items-center gap-3">
            {admins.map((a) => (
              <li key={a.memberId} className="flex items-center gap-2">
                <Avatar name={a.nickname} avatarKey={a.photoKey} url={photoOf(a)} size={34} />
                <span>
                  {a.nickname}
                  {a.left ? <span className="text-sm text-muted"> ({t.poolInfo.leftHouse})</span> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <MoreMenu
          poolId={poolId}
          member={member}
          started={pool.phase !== "UPCOMING"}
          onMoved={onMoved}
          others={list.filter((m) => !m.isMe)}
          onKicked={onKicked}
        />
      </header>
      <p role="status" className="mt-4 text-right font-semibold text-success empty:hidden">{moved}</p>
      {isIdle(member) ? <p className="mt-4 rounded-control bg-tint px-4 py-2 text-center font-medium text-link">{t.idle}</p> : null}

      {pool.phase === "REVEALED" ? <RevealPairs poolId={poolId} /> : null}

      {members.error ? <div className="mt-6"><ErrorBanner>{members.error.message}</ErrorBanner></div> : null}
      {members.loading ? <div className="mt-6"><Spinner label={t.common.loading} /></div> : null}

      {members.data ? (
        <>
          <div className="mt-12 grid gap-8 md:grid-cols-2 md:gap-0">
            {(["SENIOR", "JUNIOR"] as const).map((role, i) => (
              <section key={role} aria-labelledby={`col-${role}`} className={`flex flex-col items-center ${i === 1 ? "md:border-l md:border-ink" : ""}`}>
                <h2 id={`col-${role}`} className="mb-6 text-lg md:-mt-0">{t.role[role]}</h2>
                <ul className="w-full max-w-[260px]">
                  {of(role).length === 0 ? <li className="text-center text-muted">{t.house.nobody}</li> : null}
                  {of(role).map((m) => (
                    <li key={m.id}>
                      {row(m)}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <section aria-labelledby="col-OBSERVER" className="mt-14 flex flex-col items-center">
            <h2 id="col-OBSERVER" className="mb-4 text-lg">{t.role.OBSERVER}</h2>
            <ul className="grid w-full gap-x-6 md:grid-cols-2 md:justify-items-center">
              {of("OBSERVER").length === 0 ? <li className="text-center text-muted md:col-span-2">{t.house.nobody}</li> : null}
              {of("OBSERVER").map((m) => (
                <li key={m.id} className="w-full max-w-[260px]">
                  {row(m)}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </article>
  );
}

/**
 * The "•••" popup (FYI #11): leave the house; admins also get the house settings and "นำสมาชิกออกจากบ้าน"; anyone not in a pair
 * can move between ยังไม่จับคู่ and ผู้สังเกตการณ์ (owner 2026-12-05).
 */
function MoreMenu({
  poolId,
  member,
  started,
  onMoved,
  others,
  onKicked,
}: {
  poolId: number;
  member: PoolDetailResponse["member"] & MeExtras;
  started: boolean;
  onMoved: (to: MoveBox) => Promise<unknown>;
  others: MemberView[];
  onKicked: (nickname: string) => Promise<unknown>;
}) {
  const [kicking, setKicking] = useState(false);
  const { isAdmin, role, isPaired } = member;
  const router = useRouter();
  const { myPools, current } = useShell();
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [moveTo, setMoveTo] = useState<MoveBox | null>(null);
  // `isPaired` comes from the server; my membership is asked again each time the menu opens, because the
  // admin may have paired or moved me since the page loaded.
  const target: MoveBox | null = isPaired !== false ? null : role === "OBSERVER" ? "UNPAIRED" : "OBSERVER";

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function leave() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/pools/${poolId}/members/me`, { method: "DELETE" });
      await myPools.reload();
      router.replace("/");
    } catch (err) {
      // DELETE /members/me: anyone may leave; only the last admin is refused (409 LAST_ADMIN).
      const code = err instanceof ClientApiError ? err.code : null;
      setError(code === "LAST_ADMIN" ? t.poolInfo.leaveLastAdmin : errorMessage(err));
      setBusy(false);
    }
  }

  const item = "block w-full rounded-control px-4 py-2.5 text-left font-medium hover:bg-tint";
  return (
    <div ref={ref} className="relative ml-auto shrink-0">
      <button
        type="button"
        aria-label={t.poolInfo.more}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          if (!open) void current.reload();
          setOpen((v) => !v);
        }}
        className="flex size-11 items-center justify-center rounded-full text-ink hover:bg-tint"
      >
        <DotsIcon size={24} />
      </button>
      {open ? (
        <div role="menu" className="absolute right-0 top-12 z-10 w-56 rounded-card border border-line bg-surface p-2 shadow-float">
          {isAdmin ? (
            <Link href={`/pools/${poolId}/settings`} role="menuitem" className={item} onClick={() => setOpen(false)}>
              {t.poolInfo.settings}
            </Link>
          ) : null}
          {isAdmin ? (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                setKicking(true);
              }}
            >
              {t.poolInfo.kickMenu}
            </button>
          ) : null}
          {target ? (
            <button
              type="button"
              role="menuitem"
              className={item}
              onClick={() => {
                setOpen(false);
                setMoveTo(target);
              }}
            >
              {target === "OBSERVER" ? t.selfMove.toObserver : t.selfMove.toUnpaired}
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className={`${item} text-danger`}
            onClick={() => {
              setOpen(false);
              setError(null);
              setLeaving(true);
            }}
          >
            {t.poolInfo.leave}
          </button>
        </div>
      ) : null}
      {isAdmin ? <KickMember poolId={poolId} others={others} open={kicking} onClose={() => setKicking(false)} onKicked={onKicked} /> : null}
      <SelfMove poolId={poolId} started={started} to={moveTo} onClose={() => setMoveTo(null)} onMoved={onMoved} />
      <ConfirmDialog
        open={leaving}
        title={t.poolInfo.leaveTitle}
        confirmLabel={t.poolInfo.leave}
        busy={busy}
        onClose={() => setLeaving(false)}
        onConfirm={() => void leave()}
      >
        {t.poolInfo.leaveBody}
        {error ? <span role="alert" className="mt-3 block font-semibold text-danger">{error}</span> : null}
      </ConfirmDialog>
    </div>
  );
}
