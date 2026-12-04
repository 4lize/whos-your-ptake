"use client";

import { useState, type FormEvent } from "react";
import { createPostSchema, missionTagSchema, type CreatePostResponse, type MissionTag } from "@/lib/contracts/posts";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { SelectField, TextAreaField } from "@/components/ui/Extras";
import { TextField } from "@/components/ui/Field";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/** Write a post. พี่ can also ask other พี่ for help (a mission post). */
export function PostComposer({ poolId, canAskMission, onPosted }: { poolId: number; canAskMission: boolean; onPosted: () => void }) {
  const [kind, setKind] = useState<"NORMAL" | "MISSION">("NORMAL");
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState<MissionTag>("OTHER");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const mission = kind === "MISSION";

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = createPostSchema.safeParse(mission ? { kind, body, mission: { title, tag } } : { kind, body });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const res = await api<CreatePostResponse>(`/api/pools/${poolId}/posts`, { method: "POST", body: parsed.data });
      setBody("");
      setTitle("");
      if (res.karma.awarded) setNote(t.feed.earned(res.karma.points));
      onPosted();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={submit} noValidate className="flex flex-col gap-3">
        <h2 className="text-lg font-bold">{t.feed.composerTitle}</h2>
        {canAskMission ? (
          <fieldset className="flex flex-wrap gap-2">
            <legend className="sr-only">{t.feed.composerTitle}</legend>
            {(["NORMAL", "MISSION"] as const).map((k) => (
              <label key={k} className="cursor-pointer">
                <input type="radio" name="kind" className="peer sr-only" checked={kind === k} onChange={() => setKind(k)} />
                <span className="block rounded-full border border-line px-4 py-1.5 font-semibold text-link peer-checked:border-brand peer-checked:bg-brand peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand">
                  {k === "NORMAL" ? t.feed.normal : t.feed.mission}
                </span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        {mission ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_180px]">
            <TextField label={t.feed.missionName} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} />
            <SelectField label={t.feed.tag} value={tag} onChange={(e) => setTag(e.target.value as MissionTag)}>
              {missionTagSchema.options.map((o) => (
                <option key={o} value={o}>{t.mission.tags[o]}</option>
              ))}
            </SelectField>
          </div>
        ) : null}
        <TextAreaField label={mission ? t.feed.missionPlaceholder : t.feed.placeholder} value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} />
        <div className="flex items-center justify-end gap-3">
          {note ? <p role="status" className="font-semibold text-success">{note}</p> : null}
          <Button type="submit" busy={busy} disabled={!body.trim()}>{t.feed.submit}</Button>
        </div>
      </form>
    </Card>
  );
}
