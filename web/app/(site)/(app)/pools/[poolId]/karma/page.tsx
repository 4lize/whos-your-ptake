"use client";

import { useState, type ReactNode } from "react";
import type { GetGuessResponse } from "@/lib/contracts/guess";
import type { HintsResponse } from "@/lib/contracts/hints";
import type { KarmaMeResponse } from "@/lib/contracts/karma";
import type { RoomListItem } from "@/lib/contracts/rooms";
import { PoolGate } from "@/components/pool/PoolGate";
import { GuessDialog, JuniorPanel } from "@/components/karma/JuniorPanels";
import { KarmaHeader } from "@/components/karma/KarmaHeader";
import { Leaderboard } from "@/components/karma/Leaderboard";
import { SeniorHints } from "@/components/karma/SeniorHints";
import { ErrorBanner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { actingRole, isIdle } from "@/lib/client/members";
import { useSession } from "@/lib/client/session";
import { useResource } from "@/lib/client/useResource";

/**
 * คะแนนวิบากกรรม: wireframe 013 (น้อง) and 024 (พี่). The reveal results live here too (design-todo F):
 * after reveal the น้อง's panel shows who the พี่ really is and whether the guess was right.
 */
export default function KarmaPage() {
  return (
    <PoolGate>
      {({ member, pool }, poolId) => <Column>
        {isIdle(member) ? <p className="rounded-card bg-surface p-4 text-center text-muted shadow-card">{t.idle}</p> : null}
        {body(actingRole(member), pool.phase === "REVEALED", poolId)}
      </Column>}
    </PoolGate>
  );
}

/** Wireframe 013/024: the cards are ~610px wide, starting a little right of the feed column. */
function Column({ children }: { children: ReactNode }) {
  return <div className="flex w-full max-w-[610px] flex-col gap-8 lg:ml-[21px]">{children}</div>;
}

function body(role: "SENIOR" | "JUNIOR" | "OBSERVER", revealed: boolean, poolId: number) {
  if (role === "OBSERVER") {
    return (
      <>
        <Header poolId={poolId} observer />
        <Leaderboard poolId={poolId} />
      </>
    );
  }
  return role === "JUNIOR" ? (
    <>
      <Header poolId={poolId} />
      <MyJuniorPanel poolId={poolId} revealed={revealed} />
    </>
  ) : (
    <>
      <Header poolId={poolId} />
      <Leaderboard poolId={poolId} />
      <SeniorHints poolId={poolId} revealed={revealed} />
    </>
  );
}

function Header({ poolId, observer }: { poolId: number; observer?: boolean }) {
  const { user } = useSession();
  const karma = useResource<KarmaMeResponse>(observer ? null : `/api/pools/${poolId}/karma/me`);
  return (
    <>
      {karma.error ? <ErrorBanner>{karma.error.message}</ErrorBanner> : null}
      <KarmaHeader name={user?.realName ?? ""} photoKey={user?.photoKey ?? null} score={observer ? null : (karma.data?.total ?? null)}>
        {observer ? <p className="mt-4 text-center text-muted">{t.karma.observer}</p> : null}
      </KarmaHeader>
    </>
  );
}

function MyJuniorPanel({ poolId, revealed }: { poolId: number; revealed: boolean }) {
  const hints = useResource<HintsResponse>(`/api/pools/${poolId}/hints`);
  const guess = useResource<GetGuessResponse>(`/api/pools/${poolId}/guess`);
  const rooms = useResource<{ rooms: RoomListItem[] }>(`/api/pools/${poolId}/rooms`);
  const [picking, setPicking] = useState(false);
  const mine = hints.data?.role === "JUNIOR" ? hints.data : null;
  // My avatar room with my พี่ (an open one first; a closed one = an old pair after re-pairing).
  const pairRooms = rooms.data?.rooms.filter((r) => r.type === "PAIR" && r.mySeat === "JUNIOR") ?? [];
  const room = pairRooms.find((r) => !r.closed) ?? pairRooms[0];
  const error = hints.error ?? guess.error ?? rooms.error;

  return (
    <>
      {error ? <ErrorBanner>{error.message}</ErrorBanner> : null}
      <JuniorPanel
        avatar={room?.avatar.avatarName ? { name: room.avatar.avatarName, photoKey: room.avatar.avatarKey } : null}
        real={room?.revealedSenior ? { name: room.revealedSenior.realName, photoKey: room.revealedSenior.photoKey } : null}
        score={mine?.score ?? 0}
        hints={mine?.hints ?? null}
        loading={hints.loading}
        guess={guess.data ? { guessed: guess.data.guess?.senior ?? null, correct: guess.data.correct ?? null } : null}
        revealed={revealed}
        onGuess={() => setPicking(true)}
      />
      <GuessDialog poolId={poolId} open={picking} current={guess.data?.guess} onClose={() => setPicking(false)} onSaved={guess.reload} />
    </>
  );
}
