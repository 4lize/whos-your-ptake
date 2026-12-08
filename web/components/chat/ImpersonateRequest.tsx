"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { GrantView } from "@/lib/contracts/grants";
import type { JuniorOf, MemberView } from "@/lib/contracts/pools";
import { isActiveSenior } from "@/lib/client/members";
import type { RoomResponse } from "@/lib/contracts/rooms";
import { MaskIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { avatarPicOf, photoOf } from "@/lib/client/images";

/**
 * Frame 006 "ขอปลอมตัว": who I will be (another พี่ → I talk in that พี่'s avatar, owner rule) → which of
 * that พี่'s น้อง (#28: only น้อง). Sending opens my real-name chat with that พี่, where the request card
 * waits for their ยืนยัน (frames 008/009).
 */
export function ImpersonateRequest({ poolId, myId }: { poolId: number; myId: number }) {
  const router = useRouter();
  const seniors = useResource<{ members: MemberView[] }>(`/api/pools/${poolId}/members?role=SENIOR`);
  const [owner, setOwner] = useState<MemberView | null>(null);
  const [pick, setPick] = useState<JuniorOf | null>(null);
  const juniors = useResource<{ juniors: JuniorOf[] }>(owner ? `/api/pools/${poolId}/members/${owner.id}/juniors` : null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const owners = seniors.data?.members.filter((m) => m.id !== myId && isActiveSenior(m)) ?? [];

  async function send() {
    if (!owner || !pick) return;
    setBusy(true);
    setError(null);
    try {
      await api<{ grant: GrantView }>(`/api/pools/${poolId}/grants`, { method: "POST", body: { pairingId: pick.pairingId } });
      const dm = await api<RoomResponse>(`/api/pools/${poolId}/dm`, { method: "POST", body: { targetMemberId: owner.id } });
      router.push(`/pools/${poolId}/rooms/${dm.room.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const ownerLabel = owner ? `${owner.realName}${owner.avatarName ? ` / ${owner.avatarName}` : ""}` : t.imp.pickAs;

  return (
    <div className="flex h-full flex-col items-center overflow-y-auto px-6 pb-10 pt-[54px]">
      <h1 className="flex items-center gap-6 self-start font-bold md:ml-[290px]">
        <MaskIcon size={52} />
        {t.imp.feature}
      </h1>

      <div className="mt-[70px] flex w-full max-w-[460px] flex-col items-center">
        <p className="self-start font-bold leading-snug md:pl-6">
          {t.imp.question}
          <br />
          {t.imp.effect}
        </p>
        {error ? <div className="mt-3 w-full"><ErrorBanner>{error}</ErrorBanner></div> : null}

        <div className="mt-4 grid w-full grid-cols-[1fr_auto_1fr] items-start gap-2">
          <Picker
            label={t.imp.pickAs}
            face={owner ? { name: owner.avatarName ?? owner.nickname, avatarKey: owner.avatarKey, url: avatarPicOf(owner) } : null}
            title={ownerLabel}
            note={owner ? t.imp.asNote : null}
            empty={seniors.data && owners.length === 0 ? t.imp.noSeniors : null}
            options={owners.map((m) => ({
              key: m.id,
              face: { name: m.avatarName ?? m.nickname, avatarKey: m.avatarKey, url: avatarPicOf(m) },
              text: `${m.realName}${m.avatarName ? ` / ${m.avatarName}` : ""}`,
              onPick: () => {
                setOwner(m);
                setPick(null);
              },
            }))}
          />
          <ArrowRight />
          <Picker
            label={t.imp.pickTalk}
            disabled={!owner}
            face={pick ? { name: pick.junior.nickname, avatarKey: pick.junior.photoKey, url: photoOf(pick.junior) } : null}
            title={pick ? pick.junior.realName : t.imp.pickTalk}
            empty={juniors.data?.juniors.length === 0 ? t.imp.noJunior : null}
            options={(juniors.data?.juniors ?? []).map((j) => ({
              key: j.pairingId,
              face: { name: j.junior.nickname, avatarKey: j.junior.photoKey, url: photoOf(j.junior) },
              text: j.junior.realName,
              onPick: () => setPick(j),
            }))}
          />
        </div>

        <Button className="mt-8 min-h-12 max-w-[326px] rounded-full px-5 text-left" busy={busy} disabled={!owner || !pick} onClick={send}>
          {t.imp.sendTo(owner?.realName ?? "…")}
        </Button>
      </div>
    </div>
  );
}

type Face = { name: string; avatarKey: string | null; url?: string | null };
type Option = { key: number; face: Face; text: string; onPick: () => void };

/** A grey circle you click to choose a person (frame 006 draws two circles joined by an arrow). */
function Picker({
  label,
  face,
  title,
  note,
  options,
  empty,
  disabled,
}: {
  label: string;
  face: Face | null;
  title: string;
  note?: string | null;
  options: Option[];
  empty: string | null;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  return (
    <div ref={box} className="relative flex flex-col items-center text-center">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        className="rounded-full outline-offset-4 disabled:opacity-50"
      >
        {face ? <Avatar {...face} size={50} /> : <span className="block size-[50px] rounded-full bg-grey" />}
      </button>
      <span className="mt-2 font-bold leading-tight">{title}</span>
      {note ? <span className="mt-0.5 text-xs text-muted">{note}</span> : null}
      {open ? (
        <ul role="listbox" aria-label={label} className="absolute top-[58px] z-20 max-h-72 w-64 overflow-y-auto rounded-2xl bg-surface p-2 text-left shadow-float">
          {empty ? <li className="px-3 py-2 text-muted">{empty}</li> : null}
          {options.map((o) => (
            <Row key={o.key} onClick={() => { o.onPick(); setOpen(false); }}>
              <Avatar {...o.face} size={36} />
              <span className="min-w-0 truncate font-semibold">{o.text}</span>
            </Row>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Row({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <li role="option" aria-selected={false}>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-control px-3 py-2 hover:bg-tint">
        {children}
      </button>
    </li>
  );
}

/** Frame 006 arrow between the two circles (a plain line arrow; Figma draws it as a vector line). */
function ArrowRight() {
  return (
    <svg width="52" height="50" viewBox="0 0 52 50" aria-hidden="true" className="mt-0">
      <path d="M2 25h46M34 11l14 14-14 14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
