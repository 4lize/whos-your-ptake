import type { MemberRole } from "@/lib/contracts/common";
import type { MemberView, MyMemberView } from "@/lib/contracts/pools";
import { api, ClientApiError, errorMessage } from "./api";
import { t } from "./copy";

/**
 * What the Express backend adds to the contract types (78976bd). Optional, because the old backend in
 * web/app/api does not send them.
 */
export type MeExtras = { baseRole?: MemberRole; effectiveRole?: MemberRole; isPaired?: boolean };
export type BaseRole = { baseRole?: MemberRole };
/** GET /pools/:id also lists the admins, the ones who left after the end included (4cb0fe2). */
export type PoolAdmin = { memberId: number; realName: string; nickname: string; photoKey: string | null; photoUrl?: string | null; left: boolean };
export type PoolExtras = { admins?: PoolAdmin[] };
/** GET /members?includeLeft=true also returns the people who left or were removed, marked (b53f2c0). */
export type LeftFlag = { left?: boolean };
/** The other person of a real-name chat carries what they may do now (b53f2c0). */
export type CounterpartExtras = { effectiveRole?: MemberRole };

/** A พี่ who can be guessed or impersonated: observers, and พี่ with no pair after the start, never are. */
export const isActiveSenior = (m: { role: MemberRole } & MeExtras) => m.role === "SENIOR" && (m.effectiveRole ?? m.role) === "SENIOR";

/** Who I am underneath: an observer keeps the พี่/น้อง side of their code (it decides who they may message). */
export const baseOf = (m: { role: MemberRole } & BaseRole): MemberRole => (m.role === "OBSERVER" ? (m.baseRole ?? "SENIOR") : m.role);

/** What I may do right now: after the start, a พี่/น้อง with no pair has exactly ผู้สังเกตการณ์ rights. */
export const actingRole = (m: MyMemberView & MeExtras): MemberRole => m.effectiveRole ?? m.role;

/** Observer rights only because I have no pair (I am not in the observer box). */
export const isIdle = (m: MyMemberView & MeExtras) => m.role !== "OBSERVER" && actingRole(m) === "OBSERVER";

/** The two boxes of the pairing board a member can be moved to (contract: briefs/backend-7.md). */
export type MoveBox = "UNPAIRED" | "OBSERVER";

type MoveBody = { to: MoveBox; avatarName?: string; avatarKey?: string; avatarUrl?: string };

/** Me: unpaired ↔ observer, any phase, while not paired. */
export const moveMe = (poolId: number, body: MoveBody) => api<{ member: MemberView }>(`/api/pools/${poolId}/members/me/move`, { method: "POST", body });

/** Admin: move anyone; the server ends their pair(s) first and the partner lands in the unpaired box. */
export const moveMember = (poolId: number, memberId: number, to: MoveBox) =>
  api<{ member: MemberView }>(`/api/pools/${poolId}/members/${memberId}/move`, { method: "POST", body: { to } });

/** Admin: remove from the house (their pair ends). With a code they can join again. */
export const kickMember = (poolId: number, memberId: number) => api<{ ok: true }>(`/api/pools/${poolId}/members/${memberId}`, { method: "DELETE" });

export const errorCode = (err: unknown) => (err instanceof ClientApiError ? err.code : null);

/** Why my own move was refused, in plain Thai. */
export function selfMoveError(err: unknown): string {
  switch (errorCode(err)) {
    case "PAIRED":
      return t.selfMove.paired;
    case "JUNIOR_ADMIN":
      return t.selfMove.juniorAdmin;
    case "AVATAR_NAME_TAKEN":
      return t.avatar.nameTaken;
    case "AVATAR_NAME_REVEALS":
      return t.avatar.nameReveals;
    default:
      return errorMessage(err);
  }
}

/** Why the admin's move or kick was refused, in plain Thai. */
export function adminMoveError(err: unknown, m: { nickname: string; isMe: boolean }, paired: boolean): string {
  switch (errorCode(err)) {
    case "AVATAR_REQUIRED":
      // someone still in a pair cannot use "กลับไปรอจับคู่", so point them to the avatar page instead
      if (paired) return t.board.errAvatarPaired(m.isMe ? "คุณ" : m.nickname);
      return m.isMe ? t.board.errAvatarSelf : t.board.errAvatar(m.nickname);
    case "JUNIOR_ADMIN":
      return t.board.errJuniorAdmin(m.nickname);
    case "LAST_ADMIN":
      return t.board.errLastAdmin(m.nickname);
    case "AVATAR_NAME_TAKEN":
    case "AVATAR_NAME_REVEALS":
      return t.board.errAvatarName(m.nickname);
    default:
      return errorMessage(err);
  }
}
