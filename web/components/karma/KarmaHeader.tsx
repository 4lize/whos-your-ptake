import type { ReactNode } from "react";
import { Avatar } from "@/components/ui/Avatar";
import { t } from "@/lib/client/copy";

/**
 * Wireframe 013/024/014 top card: picture + name on the left, then "คะแนนวิบากกรรม" and the big
 * number in the middle. `score = null` draws "??" (a น้อง looking at a พี่ before reveal); hovering
 * the number explains what karma is (FYI #54).
 */
export function KarmaHeader({
  name,
  photoKey,
  photoUrl,
  score,
  children,
}: {
  name: string;
  photoKey: string | null;
  photoUrl?: string | null;
  score: number | null;
  children?: ReactNode;
}) {
  return (
    <section className="w-full rounded-[20px] bg-surface px-6 pb-9 pt-6 shadow-card">
      <div className="flex items-center gap-[18px]">
        <Avatar name={name} avatarKey={photoKey} url={photoUrl} size={50} />
        <h1 className="min-w-0 break-words text-[17px] font-semibold">{name}</h1>
      </div>
      {children}
      <div className="mt-6 flex flex-col items-center">
        <h2 className="text-[15px] font-semibold">{t.karma.score}</h2>
        <p className="group relative mt-1 cursor-help text-[72px] font-bold leading-none tabular-nums" tabIndex={0} aria-describedby="karma-help">
          {score === null ? "??" : score}
          <span
            id="karma-help"
            role="tooltip"
            className="pointer-events-none absolute left-1/2 top-full z-10 mt-2 w-[280px] -translate-x-1/2 rounded-control bg-ink px-4 py-3 text-left text-sm font-normal leading-snug text-white opacity-0 shadow-float transition-opacity group-hover:opacity-100 group-focus:opacity-100"
          >
            {t.karma.scoreHelp}
          </span>
        </p>
      </div>
    </section>
  );
}
