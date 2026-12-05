"use client";

import { useState, type FormEvent } from "react";
import { setAvatarSchema } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { ImagePicker } from "@/components/ui/ImagePicker";
import { PresetPicker } from "@/components/ui/PresetPicker";
import { ClientApiError, errorMessage } from "@/lib/client/api";
import { avatarPresets } from "@/lib/client/avatars";
import { t } from "@/lib/client/copy";
import { avatarCopy } from "@/lib/client/copy-avatar";

/**
 * What the avatar step sends: a preset picture (`avatarKey`) or an uploaded one (`avatarUrl`), never both.
 * In an `optional` form a blank name is "" and a random picture is no `avatarKey`: the server fills both.
 */
export type AvatarChoice = { avatarName: string; avatarKey?: string; avatarUrl?: string };

/** Thai sentence for the errors an avatar step can hit (join, PATCH members/me, moving back to unpaired). */
export function avatarError(err: unknown) {
  const code = err instanceof ClientApiError ? err.code : null;
  if (code === "AVATAR_NAME_TAKEN") return t.avatar.nameTaken;
  if (code === "AVATAR_NAME_REVEALS") return t.avatar.nameReveals;
  if (code === "PAIRED") return t.selfMove.paired;
  if (code === "JUNIOR_ADMIN") return t.selfMove.juniorAdmin;
  return errorMessage(err);
}

/**
 * Frame 022 "ถ้าเป็นพี่เทคจะต้องตั้งค่าหน้านี้ต่อ": ตั้งรูปโปรไฟล์อวตาร · ตั้งชื่อโปรไฟล์อวตาร · ยืนยัน.
 * Used by the join step (SENIOR code) and by the avatar page opened from the top-right profile (020: no join step).
 * `onSave` throws on failure; the error is shown in clear Thai and what was typed stays.
 * `optional` (the join step): both fields may be left blank, and the picture row starts on 🎲 (random).
 */
export function AvatarForm({
  initialName = "",
  initialKey = null,
  initialUrl = null,
  note,
  optional = false,
  onSave,
}: {
  initialName?: string;
  initialKey?: string | null;
  initialUrl?: string | null;
  note?: string;
  optional?: boolean;
  onSave: (v: AvatarChoice) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [key, setKey] = useState<string | null>(initialKey ?? (optional ? null : avatarPresets[0].key));
  const [own, setOwn] = useState(initialUrl !== null);
  const [url, setUrl] = useState(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = setAvatarSchema.partial().safeParse({
      ...(optional && name.trim() === "" ? {} : { avatarName: name }),
      ...(own || key === null ? {} : { avatarKey: key }),
    });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    if (own && !url) return setError(t.avatar.needPhoto);
    setBusy(true);
    setError(null);
    try {
      const { avatarName = "", avatarKey } = parsed.data;
      await onSave({ avatarName, avatarKey, ...(own ? { avatarUrl: url! } : {}) });
    } catch (err) {
      setError(avatarError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto mt-8 flex max-w-[416px] flex-col items-center gap-5 text-center">
      {note ? <p className="text-sm text-muted">{note}</p> : null}
      <fieldset className="w-full">
        <legend className="mx-auto font-medium">{t.avatar.setPicture}</legend>
        <div className="mt-2 flex justify-center gap-2">
          {[false, true].map((upload) => (
            <label key={String(upload)} className="cursor-pointer">
              <input type="radio" name="avatarSource" checked={own === upload} onChange={() => setOwn(upload)} className="peer sr-only" />
              <span
                className={`block rounded-full px-4 py-2 text-sm font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand ${
                  own === upload ? "bg-brand text-white" : "bg-tint text-ink hover:bg-[#cfe6f3]"
                }`}
              >
                {upload ? t.avatar.useOwn : t.avatar.usePreset}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {own ? (
        <div className="flex flex-col items-center gap-3 [&_fieldset_div]:justify-center [&_legend]:mx-auto">
          <p className="rounded-control bg-danger-bg px-4 py-2 text-sm font-medium text-danger">{t.avatar.ownWarning}</p>
          <ImagePicker legend={t.avatar.ownPhoto} url={url} onChange={setUrl} onBusy={setUploading} disabled={busy} />
        </div>
      ) : (
        <div className="flex flex-col items-center [&_div]:justify-center [&_legend]:sr-only">
          <PresetPicker
            legend={t.avatar.setPicture}
            name="avatarKey"
            presets={avatarPresets}
            value={key}
            onChange={setKey}
            none={optional ? { label: avatarCopy.randomPicture, preview: <span aria-hidden="true" className="flex size-14 items-center justify-center rounded-full bg-tint text-3xl">🎲</span> } : undefined}
          />
        </div>
      )}
      <label className="flex w-full flex-col gap-1">
        <span className="font-medium">{t.avatar.setName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={optional ? avatarCopy.randomName : t.avatar.namePlaceholder}
          maxLength={40}
          aria-invalid={error ? true : undefined}
          className="min-h-10 w-full rounded-control border border-transparent bg-page px-3 py-1.5 text-center"
        />
      </label>
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <Button type="submit" size="lg" busy={busy} disabled={own && uploading} className="w-full max-w-[326px]">
        {t.avatar.confirm}
      </Button>
    </form>
  );
}
