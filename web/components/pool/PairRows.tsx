import type { ReactNode } from "react";
import { fullName } from "./MemberRow";
import { t } from "@/lib/client/copy";

/** The pair-row look, shared by the admin's pairing board and the list after the end (owner 2026-12-05). */
export const pairBox = "w-full rounded-[20px] bg-page px-3 py-3 transition-colors";

export function PairHeads() {
  return (
    <div className="grid w-full grid-cols-2 px-6 text-center text-lg" aria-hidden="true">
      <span>{t.role.SENIOR}</span>
      <span>{t.role.JUNIOR}</span>
    </div>
  );
}

export type PairGroup = { key: number; senior: ReactNode; juniors: { key: number; node: ReactNode }[] };

/** One row per พี่: the พี่ on the left, every น้อง of theirs on the right. */
export function PairList({ label, empty, groups }: { label: string; empty: string | null; groups: PairGroup[] }) {
  return (
    <ul aria-label={label} className={`${pairBox} divide-y divide-ink/70`}>
      {empty ? <li className="py-4 text-center text-muted">{empty}</li> : null}
      {groups.map((g) => (
        <li key={g.key} className="grid gap-x-6 py-1 sm:grid-cols-2">
          <div>{g.senior}</div>
          <ul>
            {g.juniors.map((j) => (
              <li key={j.key}>{j.node}</li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** The inside of a member card: picture, then the name with any small lines under it. */
export function PersonFace({ picture, person, children }: { picture: ReactNode; person: { realName: string; nickname: string }; children?: ReactNode }) {
  return (
    <>
      {picture}
      <span className="min-w-0 flex-1 font-semibold leading-snug">
        {fullName(person)}
        {children}
      </span>
    </>
  );
}
