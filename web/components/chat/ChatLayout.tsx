"use client";

import type { PoolDetailResponse } from "@/lib/contracts/pools";
import { PoolGate } from "@/components/pool/PoolGate";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { actingRole, baseOf, isIdle, type MeExtras } from "@/lib/client/members";
import { ChatThread } from "./ChatThread";
import { ImpersonateRequest } from "./ImpersonateRequest";
import { RoomList } from "./RoomList";

// Frames 005–009: two white cards that run to the bottom of the screen; the list card hugs the left edge.
const panel = "min-h-0 overflow-hidden bg-surface shadow-card max-md:rounded-card md:rounded-t-[20px]";

/** Wireframe chat page: room list card on the left, thread (or the ขอปลอมตัว panel) on the right. Phone: one at a time. */
export function ChatLayout({ roomId, view }: { roomId: number | null; view?: "impersonate" }) {
  return <PoolGate>{({ member }, poolId) => <Chat key={poolId} member={member} poolId={poolId} roomId={roomId} view={view} />}</PoolGate>;
}

type ChatProps = { member: PoolDetailResponse["member"] & MeExtras; poolId: number; roomId: number | null; view?: "impersonate" };

function Chat({ member, poolId, roomId, view }: ChatProps) {
  const detailOpen = roomId !== null || view === "impersonate";
  const acting = actingRole(member);

  // The list headings follow who I was (พี่ / น้อง), the ขอปลอมตัว entry follows what I may do now.
  const wasSenior = baseOf(member) === "SENIOR";

  return (
    <div className="grid h-[calc(100vh-106px)] min-h-[480px] gap-4 md:grid-cols-[352px_minmax(0,1fr)] md:gap-[38px]">
      <div className={`${panel} overflow-y-auto md:rounded-tl-none ${detailOpen ? "hidden md:block" : ""}`}>
        {isIdle(member) ? <p className="px-6 pt-4 text-center text-sm text-muted">{t.idle}</p> : null}
        <RoomList poolId={poolId} activeId={roomId} isSenior={wasSenior} canImpersonate={acting === "SENIOR"} emptyBody={acting === "OBSERVER" ? t.chat.noRoomsObserver : t.chat.noRoomsBody} impersonateActive={view === "impersonate"} />
      </div>
      <section className={`${panel} ${detailOpen ? "" : "hidden md:block"}`}>
        {view === "impersonate" ? (
          acting === "SENIOR" ? (
            <ImpersonateRequest poolId={poolId} myId={member.id} />
          ) : (
            <div className="p-6"><EmptyState title={t.imp.seniorOnly} /></div>
          )
        ) : roomId ? (
          <ChatThread key={roomId} poolId={poolId} roomId={roomId} myRole={acting} />
        ) : (
          <div className="flex h-full items-center justify-center p-6 text-muted">{t.chat.pickRoom}</div>
        )}
      </section>
    </div>
  );
}
