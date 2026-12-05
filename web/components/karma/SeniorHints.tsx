"use client";

import { useState } from "react";
import type { HintsResponse, SeniorHint } from "@/lib/contracts/hints";
import type { PersonRef } from "@/lib/contracts/posts";
import { WriteIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ImagePicker } from "@/components/ui/ImagePicker";
import { fullName } from "@/components/pool/MemberRow";
import { api } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { ScoreBar } from "./ScoreBar";
import { imageOf, photoOf, uploadError } from "@/lib/client/images";

/**
 * Wireframe 024, lower cards: one card per น้อง of mine ("ชื่อน้องเทค", "ชื่อน้องเทคคนที่ 2 ถ้ามี"):
 * the น้อง's 0–100 bar and the grey box where I write the hints for 50 and 100 (pencil = edit).
 */
export function SeniorHints({ poolId, revealed }: { poolId: number; revealed: boolean }) {
  const res = useResource<HintsResponse>(`/api/pools/${poolId}/hints`);
  const data = res.data?.role === "SENIOR" ? res.data : null;
  if (res.error) return <ErrorBanner>{res.error.message}</ErrorBanner>;
  if (res.loading) return <Spinner label={t.common.loading} />;
  if (data && data.juniors.length === 0) {
    return <section className="w-full rounded-[20px] bg-surface p-6 text-center text-muted shadow-card">{t.karma.noPartner}</section>;
  }
  return (
    <>
      {data?.juniors.map((j) => (
        <JuniorCard key={j.pairingId} pairingId={j.pairingId} junior={j.junior} score={j.score} hints={j.hints} readOnly={revealed} onSaved={res.reload} />
      ))}
    </>
  );
}

function JuniorCard({
  pairingId,
  junior,
  score,
  hints,
  readOnly,
  onSaved,
}: {
  pairingId: number;
  junior: PersonRef;
  score: number;
  hints: SeniorHint[];
  readOnly: boolean;
  onSaved: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Record<number, string>>({});
  const [pictures, setPictures] = useState<Record<number, string | null>>({});
  const [uploading, setUploading] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function start() {
    setDraft(Object.fromEntries(hints.map((h) => [h.level, h.body ?? ""])));
    setPictures(Object.fromEntries(hints.map((h) => [h.level, imageOf(h)])));
    setError(null);
    setEditing(true);
  }

  async function save() {
    const changed = hints
      .map((h) => ({ h, body: (draft[h.level] ?? "").trim(), imageUrl: pictures[h.level] ?? null }))
      .filter(({ h, body, imageUrl }) => body !== (h.body ?? "") || imageUrl !== imageOf(h));
    // a hint cannot be emptied: it keeps some text or a picture
    if (changed.some(({ body, imageUrl }) => !body && !imageUrl)) return setError(t.karma.hintNeedsContent);
    setBusy(true);
    setError(null);
    try {
      for (const { h, body, imageUrl } of changed) {
        await api(`/api/pairings/${pairingId}/hints/${h.level}`, { method: "PUT", body: { body, imageUrl } });
      }
      await onSaved();
      setEditing(false);
    } catch (err) {
      setError(uploadError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={fullName(junior)} className="w-full rounded-[20px] bg-surface px-6 pb-5 pt-6 shadow-card">
      <div className="flex items-center gap-[18px]">
        <Avatar name={junior.nickname} avatarKey={junior.photoKey} url={photoOf(junior)} size={50} />
        <h2 className="min-w-0 break-words text-[16px] font-bold">{fullName(junior)}</h2>
      </div>
      <div className="mt-[72px] flex gap-8">
        <ScoreBar score={score} label={t.karma.bar(score)} />
        <div className="relative flex min-h-[340px] min-w-0 flex-1 flex-col gap-5 rounded-[24px] bg-[#e3e7ec] px-8 pb-20 pt-7">
          {error ? <ErrorBanner>{error}</ErrorBanner> : null}
          {hints.map((h) => (
            <div key={h.level}>
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-link">
                {t.karma.hintAt(h.threshold)}
                {h.unlocked ? <span className="rounded-full bg-success-bg px-2 py-0.5 text-xs text-success">{t.karma.hintOpen}</span> : null}
              </p>
              {editing ? (
                <div className="mt-1 flex flex-col gap-2">
                  <textarea
                    aria-label={t.karma.editHint(h.threshold)}
                    value={draft[h.level] ?? ""}
                    onChange={(e) => setDraft((d) => ({ ...d, [h.level]: e.target.value }))}
                    maxLength={500}
                    rows={3}
                    placeholder={t.karma.writeHintPlaceholder}
                    className="w-full resize-y rounded-control bg-surface px-4 py-3 text-base outline-none focus:ring-2 focus:ring-brand"
                  />
                  <ImagePicker
                    legend={t.karma.hintPhoto}
                    shape="photo"
                    url={pictures[h.level] ?? null}
                    onChange={(url) => setPictures((p) => ({ ...p, [h.level]: url }))}
                    onBusy={(on) => setUploading((n) => n + (on ? 1 : -1))}
                    disabled={busy}
                  />
                </div>
              ) : (
                <>
                  {h.body || !imageOf(h) ? (
                    <p className="mt-1 whitespace-pre-wrap break-words text-[17px]">{h.body || <span className="text-muted">{t.karma.hintEmpty}</span>}</p>
                  ) : null}
                  {imageOf(h) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
                    <img src={imageOf(h)!} alt={t.karma.hintPhotoAlt(h.threshold)} className="mt-2 max-h-64 max-w-full rounded-card object-contain" />
                  ) : null}
                </>
              )}
            </div>
          ))}
          {!hints.some((h) => h.body || imageOf(h)) && !editing ? <p className="text-[16px] text-muted">{t.karma.writeHintPlaceholder}</p> : null}
          {!readOnly ? (
            <div className="absolute bottom-4 right-4 flex items-center gap-3">
              {editing ? (
                <>
                  <Button variant="secondary" onClick={() => setEditing(false)} disabled={busy}>{t.karma.cancelEdit}</Button>
                  <Button onClick={() => void save()} busy={busy} disabled={uploading > 0}>{t.karma.saveHint}</Button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={start}
                  aria-label={t.karma.writeHints}
                  title={t.karma.writeHints}
                  className="flex size-[50px] items-center justify-center rounded-full bg-surface text-ink shadow-card transition-colors hover:text-brand"
                >
                  <WriteIcon size={30} />
                </button>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
