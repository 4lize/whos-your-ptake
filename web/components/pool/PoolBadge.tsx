/**
 * A house picture: a rounded square, never a circle (owner 17:00). Houses have no uploaded picture
 * yet, so it shows the first letter on a colour taken from the name (stable per house).
 */
const palette = ["#007CB7", "#2F7F6F", "#4A5FB5", "#8A4B7A", "#B05A2B", "#5B7A2E"];

function colourFor(seed: string) {
  let h = 7;
  for (const ch of seed) h = (h * 33 + ch.codePointAt(0)!) >>> 0;
  return palette[h % palette.length];
}

export function PoolBadge({ name, size = 50, selected = false }: { name: string; size?: number; selected?: boolean }) {
  // Most houses are called "บ้าน…": use the letter after it so the squares differ.
  const trimmed = name.trim().replace(/^บ้าน\s*/, "") || name.trim();
  const initial = Array.from(trimmed)[0] ?? "?";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 select-none items-center justify-center font-bold text-white ${selected ? "ring-[3px] ring-brand ring-offset-2 ring-offset-page" : ""}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.24), background: colourFor(name), fontSize: size * 0.42 }}
    >
      {initial.toUpperCase()}
    </span>
  );
}
