"use client";

import { useState, type ReactNode } from "react";
import type { GrantListResponse, GrantView } from "@/lib/contracts/grants";
import type { MissionView } from "@/lib/contracts/missions";
import type { MissionCard } from "@/lib/contracts/rooms";
import { KARMA_RULES } from "@/lib/rules/karma";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { avatarPicOf, imageOf, photoOf } from "@/lib/client/images";

/*
 * Frames 008/009 (real-name chat พี่↔พี่). The server sends the "สนใจทำภารกิจ" card as a message; everything
 * else the frames draw in this chat (ตอบรับ, ภารกิจสำเร็จ + ยืนยัน, ขอยกเลิก, the impersonation request card
 * and its "อนุญาต…" reply) is read from the missions and grants between the two of us and placed in the
 * thread by its own timestamp. The bag button opens "ภารกิจของฉัน / ภารกิจของเขา" with the actions.
 */

type Missions = { missions: MissionView[] };
export type Side = "mine" | "theirs" | "center";
export type ThreadEvent = { key: string; at: string; side: Side; node: ReactNode };

const live = (m: MissionView) => m.status === "ACCEPTED" || m.status === "SUBMITTED";
const openGrant = (g: GrantView) => g.status === "PENDING" || g.status === "ACTIVE";

/** Missions and grants between me and one other พี่ (`otherId` null = not a พี่↔พี่ chat: nothing is fetched). */
export function useDirectExtras(poolId: number, otherId: number | null) {
  const on = otherId !== null;
  const asked = useResource<Missions>(on ? `/api/pools/${poolId}/missions?view=asked` : null, 15000);
  const taken = useResource<Missions>(on ? `/api/pools/${poolId}/missions?view=taken` : null, 15000);
  const grants = useResource<GrantListResponse>(on ? `/api/pools/${poolId}/grants` : null, 15000);

  // they do it for me / I do it for them
  const theirMissions = (asked.data?.missions ?? []).filter((m) => m.doer?.memberId === otherId);
  const myMissions = (taken.data?.missions ?? []).filter((m) => m.owner.memberId === otherId);
  // they wear my avatar / I wear theirs
  const theirGrants = (grants.data?.grants ?? []).filter((g) => g.myPart === "GRANTER" && g.impersonator.memberId === otherId);
  const myGrants = (grants.data?.grants ?? []).filter((g) => g.myPart === "IMPERSONATOR" && g.senior.memberId === otherId);

  const reload = async () => {
    await Promise.all([asked.reload(), taken.reload(), grants.reload()]);
  };

  const events: ThreadEvent[] = [];
  for (const m of [...theirMissions, ...myMissions]) {
    const iOwn = m.isOwner;
    if (m.acceptedAt) {
      events.push({ key: `ma${m.id}`, at: m.acceptedAt, side: iOwn ? "mine" : "theirs", node: <EventBubble tone="ok">{t.chat.evAccepted(m.title)}</EventBubble> });
    }
    if (m.submittedAt) {
      events.push({ key: `ms${m.id}`, at: m.submittedAt, side: iOwn ? "theirs" : "mine", node: <SubmittedCard mission={m} onChanged={reload} /> });
    }
    if (m.cancelledAt) {
      events.push({ key: `mc${m.id}`, at: m.cancelledAt, side: "center", node: <EventBubble tone="stop">{t.chat.evCancelled(m.title)}</EventBubble> });
    }
  }
  for (const g of [...theirGrants, ...myGrants]) {
    const iGrant = g.myPart === "GRANTER";
    const junior = g.junior.realName;
    events.push({ key: `gr${g.id}`, at: g.requestedAt, side: iGrant ? "theirs" : "mine", node: <GrantCard grant={g} onChanged={reload} /> });
    if (g.acceptedAt) {
      events.push({ key: `ga${g.id}`, at: g.acceptedAt, side: iGrant ? "mine" : "theirs", node: <EventBubble tone="ok">{t.chat.grantAllowed(junior)}</EventBubble> });
    }
    if (g.endedAt && !openGrant(g)) {
      const byGranter = g.status === "DECLINED" || g.endReason === "REVOKED";
      const byWearer = g.endReason === "STOPPED";
      const text =
        g.status === "DECLINED"
          ? t.chat.grantDeclined(junior)
          : g.endReason === "REVOKED"
            ? t.chat.grantRevoked(junior)
            : byWearer
              ? g.acceptedAt ? t.chat.grantStopped(junior) : t.chat.grantCancelled(junior)
              : t.chat.grantOver(junior);
      const side: Side = byGranter ? (iGrant ? "mine" : "theirs") : byWearer ? (iGrant ? "theirs" : "mine") : "center";
      events.push({ key: `ge${g.id}`, at: g.endedAt, side, node: <EventBubble tone="stop">{text}</EventBubble> });
    }
  }

  const tasks = {
    mine: [...myGrants.filter(openGrant).map((g) => ({ grant: g })), ...myMissions.filter(live).map((m) => ({ mission: m }))],
    theirs: [...theirGrants.filter(openGrant).map((g) => ({ grant: g })), ...theirMissions.filter(live).map((m) => ({ mission: m }))],
  };
  return { events, tasks, reload, error: asked.error ?? taken.error ?? grants.error };
}

export type Tasks = ReturnType<typeof useDirectExtras>["tasks"];

// ---------- small pieces ----------

const pill = "inline-flex min-h-10 items-center justify-center rounded-full px-5 text-sm font-bold";
const tones = {
  go: "bg-success text-white hover:brightness-110",
  stop: "bg-danger text-white hover:brightness-110",
  grant: "bg-brand text-white hover:bg-brand-hover",
  wait: "bg-tag-bg text-tag-fg",
  done: "bg-surface text-muted",
} as const;

function Act({ tone, onClick, busy, children, className = "" }: { tone: keyof typeof tones; onClick: () => void; busy: boolean; children: ReactNode; className?: string }) {
  return (
    <button type="button" disabled={busy} onClick={onClick} className={`${pill} ${tones[tone]} disabled:opacity-60 ${className}`}>
      {children}
    </button>
  );
}

function Status({ tone, children }: { tone: "wait" | "done"; children: ReactNode }) {
  return <span className={`${pill} w-full ${tones[tone]}`}>{children}</span>;
}

/** Run one POST, then let the caller re-read. Errors stay next to the button. */
function useAct(onChanged: () => Promise<void>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(path: string, body?: unknown) {
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "POST", body });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await onChanged();
      setBusy(false);
    }
  }
  return { busy, error, run };
}

export function EventBubble({ tone, children }: { tone: "ok" | "stop"; children: ReactNode }) {
  return (
    <p className={`max-w-[270px] whitespace-pre-wrap break-words rounded-[20px] px-6 py-3 font-bold ${tone === "ok" ? "bg-success-bg text-success" : "bg-danger-bg text-danger"}`}>
      {children}
    </p>
  );
}

const cardBox = "w-[270px] max-w-full overflow-hidden rounded-[20px] bg-bubble";

/** The "สนใจทำภารกิจ" message (kind MISSION_CARD). Long post bodies scroll (#37). Tag ปลอมตัว: no button (#9, #40). */
export function MissionCardBubble({ card, isMine, onChanged }: { card: MissionCard; isMine: boolean; onChanged: () => Promise<void> }) {
  const act = useAct(onChanged);
  let foot: ReactNode;
  if (card.tag === "IMPERSONATE") foot = <p className="text-sm text-muted">{t.chat.cardImpersonateTag}</p>;
  else if (card.canAccept) {
    foot = (
      <Act tone="go" className="w-full" busy={act.busy} onClick={() => act.run(`/api/missions/${card.missionId}/accept`, { doerId: card.acceptDoerId })}>
        {t.chat.accept}
      </Act>
    );
  } else if (card.status === "OPEN") foot = isMine ? <Status tone="wait">{t.chat.waitAccept}</Status> : null;
  else if (card.status === "ACCEPTED") foot = <Status tone="done">{card.doerId === card.acceptDoerId ? t.chat.cardStatus.acceptedYou : t.chat.cardStatus.acceptedOther}</Status>;
  else foot = <Status tone="done">{card.doerId !== null && card.doerId !== card.acceptDoerId ? t.chat.cardStatus.acceptedOther : t.chat.cardStatus[card.status]}</Status>;

  return (
    <div className={cardBox}>
      <div className="px-6 pt-6">
        <p className="font-bold leading-snug">{t.chat.cardInterested(card.title)}</p>
        <p className="mt-3 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-xs text-muted">{card.body}</p>
        {imageOf(card) ? (
          // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
          <img src={imageOf(card)!} alt={t.feed.photoAlt} className="mt-3 max-h-40 w-full rounded-card object-contain" />
        ) : null}
      </div>
      <div className="flex flex-col gap-2 px-6 pb-4 pt-4">
        {act.error ? <ErrorBanner>{act.error}</ErrorBanner> : null}
        {foot}
      </div>
    </div>
  );
}

/** Frames 008/009 "ภารกิจสำเร็จแล้ว … ทั้งคู่จะได้รับวิบากกรรม 25": the doer waits, the owner confirms. */
function SubmittedCard({ mission: m, onChanged }: { mission: MissionView; onChanged: () => Promise<void> }) {
  const act = useAct(onChanged);
  const points = KARMA_RULES.MISSION_DOER.points;
  return (
    <div className={`${cardBox} px-6 pb-4 pt-6`}>
      <p className="font-bold leading-snug">{t.chat.evSubmitted(m.title)}</p>
      <p className="mt-6 text-center font-bold">{t.chat.evBothEarn}</p>
      <p className="text-center text-[40px] font-bold leading-none">{points}</p>
      <div className="mt-3 flex flex-col gap-2">
        {act.error ? <ErrorBanner>{act.error}</ErrorBanner> : null}
        {m.status === "SUBMITTED" ? (
          m.isOwner ? (
            <Act tone="go" className="w-full" busy={act.busy} onClick={() => act.run(`/api/missions/${m.id}/confirm`)}>{t.chat.confirm}</Act>
          ) : (
            <Status tone="wait">{t.chat.waitAccept}</Status>
          )
        ) : (
          <Status tone="done">{m.status === "CONFIRMED" ? t.chat.evConfirmed : t.chat.cardStatus.CANCELLED}</Status>
        )}
      </div>
    </div>
  );
}

/** Frames 008/009 impersonation request: (พี่ real name / avatar) → (น้อง) + the 24 h note; the owner presses ยืนยัน. */
function GrantCard({ grant: g, onChanged }: { grant: GrantView; onChanged: () => Promise<void> }) {
  const act = useAct(onChanged);
  const iGrant = g.myPart === "GRANTER";
  const avatarName = g.avatar.avatarName ?? t.chat.anonymousSenior;
  return (
    <div className="w-[400px] max-w-full rounded-[20px] bg-bubble px-6 pb-4 pt-6">
      <div className="grid grid-cols-[1fr_auto_1fr] items-start gap-2 text-center">
        <div className="flex flex-col items-center">
          <Avatar name={avatarName} avatarKey={g.avatar.avatarKey} url={avatarPicOf(g.avatar)} size={50} />
          <span className="mt-2 font-bold leading-tight">{`${g.senior.realName} / ${avatarName}`}</span>
          <span className="text-[11px] text-muted">{t.imp.line(g.impersonator.realName, avatarName, g.junior.realName)}</span>
        </div>
        <svg width="52" height="50" viewBox="0 0 52 50" aria-hidden="true">
          <path d="M2 25h46M34 11l14 14-14 14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <div className="flex flex-col items-center">
          <Avatar name={g.junior.nickname} avatarKey={g.junior.photoKey} url={photoOf(g.junior)} size={50} />
          <span className="mt-2 font-bold leading-tight">{g.junior.realName}</span>
        </div>
      </div>
      <p className="mt-5 text-center italic">{t.chat.grantCardNote}</p>
      <div className="mx-auto mt-3 flex max-w-[224px] flex-col gap-2">
        {act.error ? <ErrorBanner>{act.error}</ErrorBanner> : null}
        {g.status === "PENDING" ? (
          iGrant ? (
            <Act tone="grant" className="w-full" busy={act.busy} onClick={() => act.run(`/api/grants/${g.id}/accept`)}>{t.chat.confirm}</Act>
          ) : (
            <Status tone="wait">{t.chat.waitAccept}</Status>
          )
        ) : (
          <Status tone="done">{g.status === "ENDED" && !g.acceptedAt ? t.imp.requestCancelled : t.imp.status[g.status]}</Status>
        )}
      </div>
    </div>
  );
}

/** The bag button's bubble (frames 008/009): open tasks between us, with ขอยกเลิก / ส่งภารกิจ / ยืนยัน. */
export function TasksPopover({ tasks, onChanged }: { tasks: Tasks; onChanged: () => Promise<void> }) {
  const empty = tasks.mine.length === 0 && tasks.theirs.length === 0;
  return (
    <div className="w-[266px] rounded-[20px] bg-grey/60 px-4 py-4 shadow-float backdrop-blur">
      {empty ? <p className="text-sm">{t.chat.noTasks}</p> : null}
      {tasks.mine.length > 0 ? <TaskGroup title={t.chat.myTasks} items={tasks.mine} mine onChanged={onChanged} /> : null}
      {tasks.theirs.length > 0 ? <TaskGroup title={t.chat.theirTasks} items={tasks.theirs} mine={false} onChanged={onChanged} /> : null}
    </div>
  );
}

type Task = Tasks["mine"][number];

function TaskGroup({ title, items, mine, onChanged }: { title: string; items: Task[]; mine: boolean; onChanged: () => Promise<void> }) {
  return (
    <section className="mb-2 last:mb-0">
      <h3 className="flex items-center justify-center gap-2 text-xs">
        <span className="h-px w-6 bg-ink" aria-hidden="true" />
        {title}
        <span className="h-px w-6 bg-ink" aria-hidden="true" />
      </h3>
      <ul className="mt-2 flex flex-col gap-4">
        {items.map((it) => (
          <li key={"grant" in it && it.grant ? `g${it.grant.id}` : `m${(it as { mission: MissionView }).mission.id}`}>
            {"grant" in it && it.grant ? <GrantTask grant={it.grant} mine={mine} onChanged={onChanged} /> : <MissionTask mission={(it as { mission: MissionView }).mission} onChanged={onChanged} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MissionTask({ mission: m, onChanged }: { mission: MissionView; onChanged: () => Promise<void> }) {
  const act = useAct(onChanged);
  const go = m.isDoer && m.status === "ACCEPTED" ? "submit" : m.isOwner && m.status === "SUBMITTED" ? "confirm" : null;
  const wait = m.isDoer && m.status === "SUBMITTED";
  return (
    <div>
      <p className="font-bold leading-snug">{t.chat.taskMission(m.title)}</p>
      {act.error ? <div className="mt-1"><ErrorBanner>{act.error}</ErrorBanner></div> : null}
      <div className="mt-2 flex gap-2">
        <Act tone="stop" busy={act.busy} className={go || wait ? "px-2" : "w-full"} onClick={() => act.run(`/api/missions/${m.id}/cancel`)}>{t.chat.cancelAsk}</Act>
        {go ? (
          <Act tone="go" busy={act.busy} className="flex-1" onClick={() => act.run(`/api/missions/${m.id}/${go}`)}>
            {go === "submit" ? t.chat.submitMission : t.chat.confirm}
          </Act>
        ) : null}
        {wait ? <span className={`${pill} ${tones.wait} flex-1`}>{t.chat.waitConfirm}</span> : null}
      </div>
    </div>
  );
}

function GrantTask({ grant: g, mine, onChanged }: { grant: GrantView; mine: boolean; onChanged: () => Promise<void> }) {
  const act = useAct(onChanged);
  // ขอยกเลิก: the one who asked ends it (cancel/stop); the owner declines a request or revokes a live grant.
  const cancel = !mine && g.status === "PENDING" ? "decline" : "end";
  return (
    <div>
      <p className="font-bold leading-snug">{t.chat.taskTalk(g.junior.realName)}</p>
      {act.error ? <div className="mt-1"><ErrorBanner>{act.error}</ErrorBanner></div> : null}
      <div className="mt-2 flex gap-2">
        <Act tone="stop" busy={act.busy} className="flex-1 bg-mask-fg" onClick={() => act.run(`/api/grants/${g.id}/${cancel}`)}>{t.chat.cancelAsk}</Act>
        {!mine && g.status === "PENDING" ? (
          <Act tone="grant" busy={act.busy} className="flex-1" onClick={() => act.run(`/api/grants/${g.id}/accept`)}>{t.chat.confirm}</Act>
        ) : null}
      </div>
    </div>
  );
}
