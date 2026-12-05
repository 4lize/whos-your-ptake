"use client";

import { useState } from "react";
import type { GetGuessResponse } from "@/lib/contracts/guess";
import type { JuniorHint } from "@/lib/contracts/hints";
import type { MemberView } from "@/lib/contracts/pools";
import { isActiveSenior } from "@/lib/client/members";
import type { PersonRef } from "@/lib/contracts/posts";
import { QuestionIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { Overlay } from "@/components/ui/Overlay";
import { fullName } from "@/components/pool/MemberRow";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { ScoreBar } from "./ScoreBar";
import { imageOf, photoOf } from "@/lib/client/images";

/** The arrow between "my พี่'s avatar" and "who it really is" (no Figma vector: plain line arrow, logged). */
function Arrow() {
  return (
    <svg width="52" height="28" viewBox="0 0 52 28" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 14h46M36 3l12 11-12 11" />
    </svg>
  );
}

type Side = { name: string; photoKey: string | null; url?: string | null } | null;

/**
 * Wireframe 013 (and the น้อง part of 014): my พี่'s avatar → ??????? (the real พี่ after reveal),
 * the guess button (after reveal: ถูก green / ผิด red), the 0–100 bar and the hint box.
 */
export function JuniorPanel({
  avatar,
  real,
  score,
  hints,
  guess,
  revealed,
  onGuess,
  loading,
  note,
}: {
  avatar: Side;
  real: Side;
  score: number;
  hints: JuniorHint[] | null;
  guess: { guessed: PersonRef | null; correct: boolean | null } | null;
  revealed: boolean;
  onGuess?: () => void;
  loading?: boolean;
  /** Someone else's น้อง (frame 014): their hint texts are not sent to me, so the box shows this line. */
  note?: string;
}) {
  return (
    <section className="w-full rounded-[20px] bg-surface px-6 pb-6 pt-3 shadow-card">
      <div className="flex items-start justify-center gap-[46px]">
        <Person side={avatar} fallback={t.karma.unknownSenior} />
        <span className="mt-3 text-ink">
          <Arrow />
        </span>
        <Person side={revealed ? real : null} fallback={t.karma.unknownSenior} />
      </div>

      <div className="mt-3 flex flex-col items-center gap-1">
        {revealed ? (
          <span
            className={`flex h-[49px] w-[326px] max-w-full items-center justify-center rounded-full text-[15px] font-bold text-white ${
              guess?.correct === true ? "bg-[#3cb14a]" : guess?.correct === false ? "bg-[#e03a3a]" : "bg-[#9aa6b2]"
            }`}
          >
            {guess?.correct === true ? t.karma.guessRight : guess?.correct === false ? t.karma.guessWrong : t.karma.noGuess}
          </span>
        ) : onGuess ? (
          <button
            type="button"
            onClick={onGuess}
            className="flex h-[49px] w-[326px] max-w-full items-center justify-center rounded-full bg-[#a6c3ef] text-[15px] font-bold text-ink transition-colors hover:bg-[#8fb3ea]"
          >
            {t.karma.guessButton}
          </button>
        ) : null}
        {guess?.guessed ? (
          <p className="text-sm text-muted">{revealed ? t.karma.guessedName(fullName(guess.guessed)) : t.karma.myGuessNow(fullName(guess.guessed))}</p>
        ) : null}
      </div>

      <div className="mt-3 flex gap-8">
        <ScoreBar score={score} label={t.karma.bar(score)} />
        <HintBox hints={hints} loading={loading} note={note} />
      </div>
    </section>
  );
}

function Person({ side, fallback }: { side: Side; fallback: string }) {
  return (
    <div className="flex w-[110px] flex-col items-center gap-1 text-center">
      {side ? (
        <Avatar name={side.name} avatarKey={side.photoKey} url={side.url} size={50} />
      ) : (
        <span aria-hidden="true" className="flex size-[50px] items-center justify-center rounded-full bg-grey text-xl font-bold text-white">?</span>
      )}
      <span className="break-words text-[15px] font-semibold leading-tight">{side ? side.name : fallback}</span>
    </div>
  );
}

/** The grey box "คำใบ้ตามช่วง 50 หรือ 100": open hints first, then what the next lock needs. */
function HintBox({ hints, loading, note }: { hints: JuniorHint[] | null; loading?: boolean; note?: string }) {
  const open = hints?.filter((h) => h.unlocked) ?? [];
  const next = hints?.find((h) => !h.unlocked);
  return (
    <div className="flex min-h-[340px] min-w-0 flex-1 flex-col gap-4 rounded-[24px] bg-[#e3e7ec] px-8 py-7">
      {loading ? <Spinner label={t.common.loading} /> : null}
      {note ? (
        <div className="m-auto flex flex-col items-center gap-4 text-center">
          <QuestionIcon size={72} />
          <p className="text-[16px]">{note}</p>
        </div>
      ) : null}
      {hints && hints.length === 0 ? <p className="m-auto text-muted">{t.karma.noPartner}</p> : null}
      {open.map((h) => (
        <div key={h.level}>
          <p className="text-sm font-semibold text-link">{t.karma.hintAt(h.threshold)}</p>
          {h.body || !imageOf(h) ? (
            <p className="mt-1 whitespace-pre-wrap break-words text-[17px]">{h.body || <span className="text-muted">{t.karma.hintNotWritten}</span>}</p>
          ) : null}
          {imageOf(h) ? (
            // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
            <img src={imageOf(h)!} alt={t.karma.hintPhotoAlt(h.threshold)} className="mt-2 max-h-64 max-w-full rounded-card object-contain" />
          ) : null}
        </div>
      ))}
      {next ? (
        open.length === 0 ? (
          <div className="m-auto flex flex-col items-center gap-4 text-center">
            <QuestionIcon size={96} />
            <p className="text-[16px]">{t.karma.unlockTo(next.threshold)}</p>
          </div>
        ) : (
          <p className="mt-auto flex items-center gap-2 text-sm text-muted">
            <QuestionIcon size={22} />
            {t.karma.unlockNext(next.threshold)}
          </p>
        )
      ) : null}
    </div>
  );
}

/** Popup "ทายพี่เทค" (FYI #48): every พี่ in the house, with a search box. */
export function GuessDialog({
  poolId,
  open,
  current,
  onClose,
  onSaved,
}: {
  poolId: number;
  open: boolean;
  current: GetGuessResponse["guess"] | undefined;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const seniors = useResource<{ members: MemberView[] }>(open ? `/api/pools/${poolId}/members?role=SENIOR` : null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const needle = q.trim().toLowerCase();
  const list = (seniors.data?.members ?? []).filter(
    (m) => isActiveSenior(m) && (!needle || m.realName.toLowerCase().includes(needle) || m.nickname.toLowerCase().includes(needle)),
  );

  async function pick(id: number) {
    setBusy(id);
    setError(null);
    try {
      await api(`/api/pools/${poolId}/guess`, { method: "PUT", body: { seniorId: id } });
      await onSaved();
      setQ("");
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Overlay open={open} onClose={onClose} label={t.karma.guessTitle} size="md">
      <h2 className="text-[22px] font-bold">{t.karma.guessTitle}</h2>
      <p className="text-muted">{t.karma.guessHelp}</p>
      <label className="mt-4 block">
        <span className="sr-only">{t.karma.guessSearch}</span>
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t.karma.guessSearch}
          className="w-full rounded-full bg-page px-5 py-2.5 text-base outline-none focus:ring-2 focus:ring-brand"
        />
      </label>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      {seniors.loading ? <div className="mt-3"><Spinner label={t.common.loading} /></div> : null}
      <ul className="mt-3 flex max-h-[50vh] flex-col gap-1 overflow-y-auto">
        {seniors.data && list.length === 0 ? <li className="py-3 text-center text-muted">{t.karma.guessNone}</li> : null}
        {list.map((m) => {
          const chosen = current?.seniorId === m.id;
          return (
            <li key={m.id}>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => void pick(m.id)}
                className={`flex w-full items-center gap-3 rounded-control px-3 py-2 text-left transition-colors hover:bg-tint ${chosen ? "bg-tint" : ""}`}
              >
                <Avatar name={m.nickname} avatarKey={m.photoKey} url={photoOf(m)} size={40} />
                <span className="min-w-0 flex-1 font-semibold">{fullName(m)}</span>
                <span className={`text-sm font-semibold ${chosen ? "text-brand" : "text-link"}`}>
                  {busy === m.id ? t.common.loading : chosen ? t.karma.guessCurrent : t.karma.guessThis}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </Overlay>
  );
}
