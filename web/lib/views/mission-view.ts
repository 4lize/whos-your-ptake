import type { MissionView } from "@/lib/contracts/missions";
import { personSelect, toPersonRef, type PersonRow } from "./post-view";

export const missionSelect = {
  id: true,
  postId: true,
  title: true,
  tag: true,
  status: true,
  acceptedAt: true,
  submittedAt: true,
  confirmedAt: true,
  cancelledAt: true,
  doerId: true,
  doer: { select: personSelect },
  post: { select: { body: true, createdAt: true, authorId: true, author: { select: personSelect } } },
  interests: { select: { memberId: true, member: { select: personSelect } }, orderBy: { createdAt: "asc" } },
} as const;

export type MissionRow = {
  id: number;
  postId: number;
  title: string;
  tag: MissionView["tag"];
  status: MissionView["status"];
  acceptedAt: Date | null;
  submittedAt: Date | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  doerId: number | null;
  doer: PersonRow | null;
  post: { body: string; createdAt: Date; authorId: number; author: PersonRow };
  interests: { memberId: number; member: PersonRow }[];
};

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/** view ของภารกิจตามผู้ดู — เฉพาะเจ้าของเห็นรายชื่อคนสนใจ (candidates) */
export function toMissionView(row: MissionRow, viewerMemberId: number): MissionView {
  const isOwner = row.post.authorId === viewerMemberId;
  return {
    id: row.id,
    postId: row.postId,
    title: row.title,
    tag: row.tag,
    status: row.status,
    body: row.post.body,
    createdAt: row.post.createdAt.toISOString(),
    owner: toPersonRef(row.post.author),
    doer: row.doer ? toPersonRef(row.doer) : null,
    isOwner,
    isDoer: row.doerId === viewerMemberId,
    iAmInterested: row.interests.some((i) => i.memberId === viewerMemberId),
    interestCount: row.interests.length,
    ...(isOwner ? { candidates: row.interests.map((i) => toPersonRef(i.member)) } : {}),
    acceptedAt: iso(row.acceptedAt),
    submittedAt: iso(row.submittedAt),
    confirmedAt: iso(row.confirmedAt),
    cancelledAt: iso(row.cancelledAt),
  };
}
