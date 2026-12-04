/**
 * Round avatar. Real photos/presets come later (avatarKey / photoKey); until then a coloured
 * circle with the first letter of the name. Colour is derived from the name so it is stable.
 */
const palette = ["#007CB7", "#2F7F6F", "#8A4B7A", "#B05A2B", "#4A5FB5", "#5B7A2E"];

function colourFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return palette[h % palette.length];
}

export function Avatar({ name, size = 44, className = "" }: { name: string; size?: number; className?: string }) {
  const initial = Array.from(name.trim())[0] ?? "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ${className}`}
      style={{ width: size, height: size, background: colourFor(name), fontSize: size * 0.42 }}
    >
      {initial.toUpperCase()}
    </span>
  );
}
