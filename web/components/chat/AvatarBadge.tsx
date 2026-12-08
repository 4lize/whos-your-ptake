import { avatarCopy } from "@/lib/client/copy-avatar";

/** Marks a chat where the พี่ speaks as their avatar (not a real-name chat). */
export function AvatarBadge() {
  return <span className="shrink-0 rounded-full border border-mask-line bg-mask-bg px-2 py-0.5 text-xs font-semibold text-mask-fg">{avatarCopy.badge}</span>;
}
