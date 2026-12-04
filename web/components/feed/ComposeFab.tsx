"use client";

import { useState } from "react";
import { WriteIcon } from "@/components/icons";
import { Overlay } from "@/components/ui/Overlay";
import { t } from "@/lib/client/copy";
import { PostComposer } from "./PostComposer";

/**
 * Wireframe 001/012: the round pencil button bottom-right; it opens the composer overlay (002).
 * On the missions page the composer starts on "ภารกิจ".
 */
export function ComposeFab({
  poolId,
  canAskMission,
  startAsMission,
  onPosted,
}: {
  poolId: number;
  canAskMission: boolean;
  startAsMission?: boolean;
  onPosted: (note: string | null) => void;
}) {
  const [writing, setWriting] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setWriting(true)}
        aria-label={t.home.write}
        title={t.home.write}
        className="fixed bottom-6 right-6 z-20 flex size-[70px] items-center justify-center rounded-full bg-surface text-ink shadow-float transition hover:bg-tint hover:text-brand lg:bottom-[43px] lg:right-[84px]"
      >
        <WriteIcon size={40} />
      </button>
      <Overlay open={writing} onClose={() => setWriting(false)} label={t.feed.composerTitle}>
        <PostComposer
          poolId={poolId}
          canAskMission={canAskMission}
          startAsMission={startAsMission}
          onPosted={(n) => {
            setWriting(false);
            onPosted(n);
          }}
        />
      </Overlay>
    </>
  );
}
