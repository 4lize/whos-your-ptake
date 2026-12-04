"use client";

import { PoolGate } from "@/components/pool/PoolGate";
import { Card } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { t } from "@/lib/client/copy";
import { ChatThread } from "./ChatThread";
import { RoomList } from "./RoomList";

const panel = "min-h-0 overflow-hidden rounded-card bg-surface shadow-card";

/** Wireframe chat page: room list card on the left, thread card on the right. Phone: one at a time. */
export function ChatLayout({ roomId }: { roomId: number | null }) {
  return (
    <PoolGate>
      {({ member }, poolId) =>
        member.role === "OBSERVER" ? (
          <Card>
            <EmptyState title={t.chat.noRooms} />
          </Card>
        ) : (
          <div className="grid h-[calc(100vh-120px)] min-h-[480px] gap-4 md:grid-cols-[320px_minmax(0,1fr)]">
            <div className={`${panel} overflow-y-auto ${roomId ? "hidden md:block" : ""}`}>
              <RoomList poolId={poolId} activeId={roomId} />
            </div>
            <section className={`${panel} ${roomId ? "" : "hidden md:block"}`}>
              {roomId ? (
                <ChatThread key={roomId} poolId={poolId} roomId={roomId} />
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
