"use client";

import { useState, type FormEvent } from "react";
import { createPostSchema, missionTagSchema, type CreatePostResponse, type MissionTag } from "@/lib/contracts/posts";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { ImagePicker } from "@/components/ui/ImagePicker";
import { api } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { uploadError } from "@/lib/client/images";

/** The three mission tags (owner 17:25): อื่นๆ (default, FYI #8), ส่งของ, ปลอมตัว. */
const TAG_ORDER = ["OTHER", "DELIVERY", "IMPERSONATE"];
const tagLabel = (tag: string) => (t.mission.tags as Record<string, { short: string; full: string }>)[tag] ?? { short: tag, full: tag };

const pill = (on: boolean) =>
  `block rounded-full px-5 py-2 font-semibold transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand ${
    on ? "bg-brand text-white" : "bg-tint text-ink hover:bg-[#cfe6f3]"
  }`;

/**
 * Wireframe 002: write a post in the dark overlay. Buttons choose "โพสต์ธรรมดา" or "ภารกิจ"; a
 * mission post also picks a tag (default อื่นๆ) and gets a mission name. Missions are for พี่ only.
 */
export function PostComposer({
  poolId,
  canAskMission,
  startAsMission,
  onPosted,
}: {
  poolId: number;
  canAskMission: boolean;
  startAsMission?: boolean;
  onPosted: (note: string | null) => void;
}) {
  const [kind, setKind] = useState<"NORMAL" | "MISSION">(startAsMission && canAskMission ? "MISSION" : "NORMAL");
  const [body, setBody] = useState("");
  const [title, setTitle] = useState("");
  const [tag, setTag] = useState<MissionTag>("OTHER");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mission = kind === "MISSION";
  const tags = TAG_ORDER.filter((x): x is MissionTag => (missionTagSchema.options as readonly string[]).includes(x));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = createPostSchema.safeParse(mission ? { kind, body, mission: { title, tag } } : { kind, body });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (uploading) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<CreatePostResponse>(`/api/pools/${poolId}/posts`, { method: "POST", body: imageUrl ? { ...parsed.data, imageUrl } : parsed.data });
      onPosted(res.karma.awarded ? t.feed.earned(res.karma.points) : null);
    } catch (err) {
      setError(uploadError(err)); // also says why a picture was refused (BAD_IMAGE_URL)
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-5">
      <h2 className="text-[22px] font-bold">{t.feed.composerTitle}</h2>
      {canAskMission ? (
        <fieldset className="flex flex-wrap gap-3">
          <legend className="sr-only">{t.feed.kind}</legend>
          {(["NORMAL", "MISSION"] as const).map((k) => (
            <label key={k} className="cursor-pointer">
              <input
                type="radio"
                name="kind"
                value={k}
                aria-label={k === "NORMAL" ? t.feed.normal : t.feed.mission}
                className="peer sr-only"
                checked={kind === k}
                onChange={() => setKind(k)}
              />
              <span className={pill(kind === k)}>{k === "NORMAL" ? t.feed.normal : t.feed.mission}</span>
            </label>
          ))}
        </fieldset>
      ) : null}

      {mission ? (
        <>
          <fieldset className="flex flex-wrap gap-3">
            <legend className="mb-2 font-semibold">{t.feed.tag}</legend>
            {tags.map((x) => (
              <label key={x} className="cursor-pointer" title={tagLabel(x).full}>
                <input
                  type="radio"
                  name="tag"
                  value={x}
                  aria-label={tagLabel(x).short}
                  className="peer sr-only"
                  checked={tag === x}
                  onChange={() => setTag(x)}
                />
                <span className={pill(tag === x)}>{tagLabel(x).short}</span>
              </label>
            ))}
          </fieldset>
          <p className="-mt-2 text-sm text-muted">{tagLabel(tag).full}</p>
          <label className="flex flex-col gap-1.5">
            <span className="font-semibold">{t.feed.missionName}</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              className="rounded-control border border-line bg-page px-4 py-2.5 text-base"
            />
          </label>
        </>
      ) : null}

      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <label className="flex flex-col gap-1.5">
        <span className="sr-only">{mission ? t.feed.missionPlaceholder : t.feed.placeholder}</span>
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          maxLength={2000}
          rows={7}
          autoFocus
          placeholder={mission ? t.feed.missionPlaceholder : t.feed.placeholder}
          className="min-h-[180px] w-full resize-y rounded-control border border-line bg-page px-4 py-3 text-lg"
        />
      </label>
      <ImagePicker legend={t.feed.photo} shape="photo" url={imageUrl} onChange={setImageUrl} onBusy={setUploading} disabled={busy} />
      <div className="flex justify-end">
        <Button type="submit" size="lg" busy={busy} disabled={!body.trim() || uploading} className="min-w-40">
          {t.feed.submit}
        </Button>
      </div>
    </form>
  );
}
