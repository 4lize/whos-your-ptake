"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { Card } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { actingRole, isIdle } from "@/lib/client/members";
import { ChatThread } from "./ChatThread";
import { ImpersonateRequest } from "./ImpersonateRequest";
import { RoomList } from "./RoomList";

// Frames 005–009: two white cards that run to the bottom of the screen; the list card hugs the left edge.
const panel = "min-h-0 overflow-hidden bg-surface shadow-card max-md:rounded-card md:rounded-t-[20px]";

/** Wireframe chat page: room list card on the left, thread (or the ขอปลอมตัว panel) on the right. Phone: one at a time. */
export function ChatLayout({ roomId, view }: { roomId: number | null; view?: "impersonate" }) {
  const detailOpen = roomId !== null || view === "impersonate";
  return (
    <PoolGate>
      {({ member }, poolId) =>
        actingRole(member) === "OBSERVER" ? (
          <Card>
            <EmptyState title={t.chat.noRooms}>{isIdle(member) ? t.idle : null}</EmptyState>
          </Card>
        ) : (
          <div className="grid h-[calc(100vh-106px)] min-h-[480px] gap-4 md:grid-cols-[352px_minmax(0,1fr)] md:gap-[38px]">
            <div className={`${panel} overflow-y-auto md:rounded-tl-none ${detailOpen ? "hidden md:block" : ""}`}>
              <RoomList poolId={poolId} activeId={roomId} isSenior={actingRole(member) === "SENIOR"} impersonateActive={view === "impersonate"} />
            </div>
            <section className={`${panel} ${detailOpen ? "" : "hidden md:block"}`}>
              {view === "impersonate" ? (
                actingRole(member) === "SENIOR" ? (
                  <ImpersonateRequest poolId={poolId} myId={member.id} />
                ) : (
                  <div className="p-6"><EmptyState title={t.imp.seniorOnly} /></div>
                )
              ) : roomId ? (
                <ChatThread key={roomId} poolId={poolId} roomId={roomId} myRole={actingRole(member)} />
              ) : (
                <div className="flex h-full items-center justify-center p-6 text-muted">{t.chat.pickRoom}</div>
              )}
            </section>
          </div>
        )
      }
    </PoolGate>
  );
}
