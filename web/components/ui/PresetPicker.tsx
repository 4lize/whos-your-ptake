import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import type { PicturePreset } from "@/lib/client/avatars";

const ring = "block rounded-full p-1 ring-brand peer-checked:ring-4 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-brand";

/** A row of round pictures that behaves as one radio group. `none` adds a "no picture" choice. */
export function PresetPicker({
  legend,
  hint,
  name,
  presets,
  value,
  onChange,
  disabled,
  none,
}: {
  legend: string;
  hint?: string;
  name: string;
  presets: readonly PicturePreset[];
  value: string | null;
  onChange: (key: string | null) => void;
  disabled?: boolean;
  none?: { label: string; preview: ReactNode };
}) {
  const choices = [...(none ? [{ key: null, label: none.label, preview: none.preview }] : []), ...presets.map((p) => ({ key: p.key, label: p.label, preview: <Avatar name={p.label} avatarKey={p.key} size={56} /> }))];
  return (
    <fieldset disabled={disabled}>
      <legend className="font-semibold">{legend}</legend>
      {hint ? <p className="text-sm text-muted">{hint}</p> : null}
      <div className="mt-2 flex flex-wrap gap-3">
        {choices.map((c) => (
          <label key={c.key ?? "none"} title={c.label} className="cursor-pointer">
            <input type="radio" name={name} value={c.key ?? ""} checked={value === c.key} onChange={() => onChange(c.key)} className="peer sr-only" />
            <span className={ring}>{c.preview}</span>
            <span className="sr-only">{c.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
