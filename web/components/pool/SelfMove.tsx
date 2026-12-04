"use client";

import { useState } from "react";
import { AvatarForm } from "@/components/auth/AvatarForm";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Extras";
import { Overlay } from "@/components/ui/Overlay";
import { t } from "@/lib/client/copy";
import { errorCode, moveMe, selfMoveError, type MoveBox } from "@/lib/client/members";

/**
 * Moving myself between ยังไม่จับคู่ and ผู้สังเกตการณ์ (owner 2026-12-05: any time while not paired).
 * `to` = the move being asked about (null = closed). A พี่ going back without a stored avatar
 * (400 AVATAR_REQUIRED) gets the same avatar step as when joining, then moves in one call.
 */
export function SelfMove({
  poolId,
  started,
  to,
  onClose,
  onMoved,
}: {
  poolId: number;
  started: boolean;
  to: MoveBox | null;
  onClose: () => void;
  onMoved: (to: MoveBox) => Promise<unknown>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarStep, setAvatarStep] = useState<{ note: string } | null>(null);

  function close() {
    setError(null);
    setAvatarStep(null);
    onClose();
  }

  async function move(target: MoveBox, avatar?: { avatarName: string; avatarKey: string }) {
    await moveMe(poolId, { to: target, ...avatar });
    await onMoved(target);
    close();
  }

  async function confirm() {
    if (!to) return;
    setBusy(true);
    setError(null);
    try {
      await move(to);
    } catch (err) {
      const code = errorCode(err);
      if (code === "AVATAR_REQUIRED") setAvatarStep({ note: t.selfMove.avatarNote });
      // the stored avatar name was taken in the meantime: pick a new one in the same step
      else if (code === "AVATAR_NAME_TAKEN" || code === "AVATAR_NAME_REVEALS") setAvatarStep({ note: selfMoveError(err) });
      else setError(selfMoveError(err));
    } finally {
      setBusy(false);
    }
  }

  const observer = to === "OBSERVER";
  return (
    <>
      <ConfirmDialog
        open={to !== null && avatarStep === null}
        title={observer ? t.selfMove.observerTitle : t.selfMove.unpairedTitle}
        confirmLabel={observer ? t.selfMove.toObserver : t.selfMove.toUnpaired}
        busy={busy}
        onClose={() => {
          // the dialog also closes itself when the avatar step takes over; only a real "back" closes the flow
          if (!avatarStep) close();
        }}
        onConfirm={() => void confirm()}
      >
        {observer ? t.selfMove.observerBody : t.selfMove.unpairedBody}
        {!observer && started ? <span className="mt-2 block">{t.board.idleRights}</span> : null}
        {error ? <span role="alert" className="mt-3 block font-semibold text-danger">{error}</span> : null}
      </ConfirmDialog>
      <Overlay open={avatarStep !== null} onClose={close} label={t.selfMove.avatarTitle} size="md">
        <h2 className="text-center text-[22px] font-bold">{t.selfMove.avatarTitle}</h2>
        {/* AvatarForm shows the server's refusal (name taken / reveals / paired) and keeps what was typed */}
        <AvatarForm note={avatarStep?.note} onSave={(v) => move("UNPAIRED", v)} />
        <div className="mt-3 flex justify-center">
          <Button variant="ghost" onClick={close}>{t.common.cancel}</Button>
        </div>
      </Overlay>
    </>
  );
}
