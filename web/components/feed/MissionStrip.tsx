import Link from "next/link";
import { HandshakeIcon } from "@/components/icons";

const base = "flex w-[161px] shrink-0 items-center justify-center gap-2 px-3 text-ink transition-colors";

/**
 * Wireframe 012: the light-blue strip at the bottom-right of a mission card with the Figma handshake
 * (= รับภารกิจ). `label` is the accessible name and the tooltip; `note` replaces the icon when the
 * strip only shows a state (already interested, my own mission).
 */
export function MissionStrip({
  label,
  onClick,
  href,
  busy,
  note,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  busy?: boolean;
  note?: string;
}) {
  if (note) {
    return <p className={`${base} bg-tint text-center text-sm font-semibold text-link`}>{note}</p>;
  }
  const icon = <HandshakeIcon size={78} className="h-[40px]" />;
  if (href) {
    return (
      <Link href={href} aria-label={label} title={label} className={`${base} bg-[#a6c3ef] hover:bg-[#8fb3ea]`}>
        {icon}
      </Link>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={busy} aria-label={label} title={label} className={`${base} bg-[#a6c3ef] hover:bg-[#8fb3ea] disabled:opacity-60`}>
      {icon}
    </button>
  );
}
