"use client";

import { useState, type FormEvent } from "react";
import { setAvatarSchema } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { PresetPicker } from "@/components/ui/PresetPicker";
import { ClientApiError, errorMessage } from "@/lib/client/api";
import { avatarPresets } from "@/lib/client/avatars";
import { t } from "@/lib/client/copy";

/** Thai sentence for the errors an avatar step can hit (join, PATCH members/me, moving back to unpaired). */
export function avatarError(err: unknown) {
  const code = err instanceof ClientApiError ? err.code : null;
  if (code === "AVATAR_NAME_TAKEN") return t.avatar.nameTaken;
  if (code === "AVATAR_NAME_REVEALS") return t.avatar.nameReveals;
  if (code === "KICKED") return t.join.kicked;
  if (code === "PAIRED") return t.selfMove.paired;
  if (code === "JUNIOR_ADMIN") return t.selfMove.juniorAdmin;
  return errorMessage(err);
}

/**
 * Frame 022 "ถ้าเป็นพี่เทคจะต้องตั้งค่าหน้านี้ต่อ": ตั้งรูปโปรไฟล์อวตาร · ตั้งชื่อโปรไฟล์อวตาร · ยืนยัน.
 * Used by the join step (SENIOR code) and by the avatar page opened from the top-right profile (020: no join step).
 * `onSave` throws on failure; the error is shown in clear Thai and what was typed stays.
 */
export function AvatarForm({
  initialName = "",
  initialKey = null,
  note,
  onSave,
}: {
  initialName?: string;
  initialKey?: string | null;
  note?: string;
  onSave: (v: { avatarName: string; avatarKey: string }) => Promise<void>;
}) {
  const [name, setName] = useState(initialName);
  const [key, setKey] = useState<string>(initialKey ?? avatarPresets[0].key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = setAvatarSchema.safeParse({ avatarName: name, avatarKey: key });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      await onSave(parsed.data);
    } catch (err) {
      setError(avatarError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto mt-8 flex max-w-[416px] flex-col items-center gap-5 text-center">
      {note ? <p className="text-sm text-muted">{note}</p> : null}
      <div className="flex flex-col items-center [&_legend]:mx-auto [&_legend]:font-medium [&_div]:justify-center">
        <PresetPicker legend={t.avatar.setPicture} name="avatarKey" presets={avatarPresets} value={key} onChange={(k) => k && setKey(k)} />
      </div>
      <label className="flex w-full flex-col gap-1">
        <span className="font-medium">{t.avatar.setName}</span>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.avatar.namePlaceholder}
          maxLength={40}
          aria-invalid={error ? true : undefined}
          className="min-h-10 w-full rounded-control border border-transparent bg-page px-3 py-1.5 text-center"
        />
      </label>
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <Button type="submit" size="lg" busy={busy} className="w-full max-w-[326px]">
        {t.avatar.confirm}
      </Button>
    </form>
  );
}
