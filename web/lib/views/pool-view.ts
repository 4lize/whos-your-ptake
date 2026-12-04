import type { MyMemberView, PoolView } from "@/lib/contracts/pools";
import { poolPhase } from "@/lib/rules/time";

type PoolRow = {
  id: number;
  name: string;
  description: string;
  startAt: Date;
  endAt: Date;
  revealedAt: Date | null;
  createdAt: Date;
};

export function toPoolView(p: PoolRow, now: Date): PoolView {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    startAt: p.startAt.toISOString(),
    endAt: p.endAt.toISOString(),
    revealedAt: p.revealedAt ? p.revealedAt.toISOString() : null,
    phase: poolPhase(p, now),
    createdAt: p.createdAt.toISOString(),
  };
}

type MyMemberRow = {
  id: number;
  poolId: number;
  role: MyMemberView["role"];
  isAdmin: boolean;
  avatarName: string | null;
  avatarKey: string | null;
  joinedAt: Date;
};

export function toMyMemberView(m: MyMemberRow): MyMemberView {
  return {
    id: m.id,
    poolId: m.poolId,
    role: m.role,
    isAdmin: m.isAdmin,
    avatarName: m.role === "SENIOR" ? m.avatarName : null,
    avatarKey: m.role === "SENIOR" ? m.avatarKey : null,
    joinedAt: m.joinedAt.toISOString(),
  };
}

// พี่ที่ยังไม่ตั้งอวตารต้องตั้งก่อนใช้งาน
export const needsAvatar = (m: { role: string; avatarName: string | null }) =>
  m.role === "SENIOR" && !m.avatarName;
