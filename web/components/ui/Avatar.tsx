/**
 * Round avatar. An uploaded picture (`url`) wins; else a preset key (a พี่'s alias picture) shows its
 * picture; otherwise a coloured circle with the first letter of the name (colour derived from the name,
 * so it is stable).
 */
import { findAvatarPreset } from "@/lib/client/avatars";

const palette = ["#007CB7", "#2F7F6F", "#8A4B7A", "#B05A2B", "#4A5FB5", "#5B7A2E"];

function colourFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return palette[h % palette.length];
}

type Props = { name: string; avatarKey?: string | null; url?: string | null; size?: number; className?: string };

export function Avatar({ name, avatarKey, url, size = 44, className = "" }: Props) {
  if (url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- plain <img>: no next/image config for blob urls
      <img src={url} alt="" aria-hidden="true" className={`inline-block shrink-0 rounded-full object-cover ${className}`} style={{ width: size, height: size }} />
    );
  }
  const preset = findAvatarPreset(avatarKey);
  const initial = Array.from(name.trim())[0] ?? "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${className}`}
      style={{ width: size, height: size, background: preset?.bg ?? colourFor(name), fontSize: size * (preset ? 0.55 : 0.42) }}
    >
      {preset ? preset.emoji : initial.toUpperCase()}
    </span>
  );
}

/** Two overlapping circles: who is behind, and (small, in front) who is wearing it. */
export function StackedAvatar({ back, front, size = 48 }: { back: Omit<Props, "size">; front: Omit<Props, "size">; size?: number }) {
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <Avatar {...back} size={size} />
      <Avatar {...front} size={Math.round(size * 0.5)} className="absolute -bottom-1 -right-1 ring-2 ring-surface" />
    </span>
  );
}
