"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { shrinkImage, uploadError, uploadImage } from "@/lib/client/images";

type Props = {
  legend: string;
  hint?: string;
  /** The uploaded picture in use, or null when the preset (or nothing) shows. */
  url: string | null;
  /** A new upload, or null after "ลบรูป". The form still has to be saved by its owner. */
  onChange: (url: string | null) => void;
  /** "circle" for faces, "photo" for a picture inside a post or a hint. */
  shape?: "circle" | "photo";
  /** True while a picture is being prepared or uploaded, so the form can hold its save button. */
  onBusy?: (busy: boolean) => void;
  disabled?: boolean;
};

/** The one picker for every uploaded picture: choose → shrink → preview → upload, and "ลบรูป". */
export function ImagePicker({ legend, hint, url, onChange, shape = "circle", onBusy, disabled }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The local preview lives only as long as the upload that made it.
  useEffect(() => {
    if (!local) return;
    return () => URL.revokeObjectURL(local);
  }, [local]);

  async function pick(file: File) {
    setError(null);
    setBusy(true);
    onBusy?.(true);
    try {
      const small = await shrinkImage(file);
      setLocal(URL.createObjectURL(small));
      onChange(await uploadImage(small));
    } catch (err) {
      setError(uploadError(err));
    } finally {
      setLocal(null);
      setBusy(false);
      onBusy?.(false);
    }
  }

  const shown = local ?? url;
  return (
    <fieldset disabled={disabled}>
      <legend className="font-semibold">{legend}</legend>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {shown ? (
          // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
          <img src={shown} alt={t.upload.preview} className={shape === "circle" ? "size-[88px] shrink-0 rounded-full object-cover" : "max-h-48 max-w-full rounded-card object-contain"} />
        ) : null}
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be chosen again
            if (file) void pick(file);
          }}
        />
        <Button variant="secondary" busy={busy} onClick={() => input.current?.click()}>
          {url ? t.upload.change : t.upload.choose}
        </Button>
        {url ? (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              setError(null);
              onChange(null);
            }}
          >
            {t.upload.remove}
          </Button>
        ) : null}
        <p role="status" className="text-sm text-muted empty:hidden">{busy ? t.upload.uploading : ""}</p>
      </div>
      {error ? <div className="mt-2"><ErrorBanner>{error}</ErrorBanner></div> : null}
    </fieldset>
  );
}
