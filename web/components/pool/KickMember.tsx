"use client";

import { useState } from "react";
import type { MemberView } from "@/lib/contracts/pools";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar } from "@/components/ui/Avatar";
import { ConfirmDialog } from "@/components/ui/Extras";
import { Overlay } from "@/components/ui/Overlay";
import { t } from "@/lib/client/copy";
import { adminMoveError, kickMember } from "@/lib/client/members";
import { photoOf } from "@/lib/client/images";

/**
 * "นำสมาชิกออกจากบ้าน" from the house info ••• popup (owner 2026-12-05): pick a person, confirm, done.
 * The pairing board in the settings has the same action (menu and drop zone).
 */
export function KickMember({
  poolId,
  others,
  open,
  onClose,
  onKicked,
}: {
  poolId: number;
  others: MemberView[];
  open: boolean;
  onClose: () => void;
  onKicked: (nickname: string) => Promise<unknown>;
}) {
  const [picked, setPicked] = useState<MemberView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setPicked(null);
    setError(null);
    setBusy(false);
    onClose();
  }

  async function confirm() {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await kickMember(poolId, picked.id);
      await onKicked(picked.nickname);
      close();
    } catch (err) {
      setError(adminMoveError(err, picked, false));
      setBusy(false);
    }
  }

  return (
    <>
      {/* picking someone closes the list, which also fires its onClose: only a real dismissal ends the flow */}
      <Overlay open={open && !picked} onClose={() => (picked ? undefined : close())} label={t.poolInfo.kickPick} size="md">
        <h2 className="text-center text-xl font-bold">{t.poolInfo.kickPick}</h2>
        <ul className="mt-5 flex flex-col gap-1">
          {others.length === 0 ? <li className="py-4 text-center text-muted">{t.poolInfo.kickNone}</li> : null}
          {others.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => setPicked(m)} className="flex w-full items-center gap-4 rounded-control px-3 py-2 text-left hover:bg-tint">
                <Avatar name={m.nickname} avatarKey={m.photoKey} url={photoOf(m)} size={40} />
                <span className="min-w-0 flex-1 font-semibold leading-snug">{fullName(m)}</span>
                <span className="text-sm text-muted">{t.role[m.role]}</span>
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={close} className="mx-auto mt-5 block rounded-full px-4 py-2 text-link hover:bg-tint">
          {t.common.cancel}
        </button>
      </Overlay>
      <ConfirmDialog
        open={open && picked !== null}
        title={t.board.kickTitle(picked?.nickname ?? "")}
        confirmLabel={t.board.kick}
        danger
        busy={busy}
        onClose={close}
        onConfirm={() => void confirm()}
      >
        {[t.poolInfo.kickPairEnds, t.board.kickKeeps, t.board.kickCanReturn].map((line) => (
          <span key={line} className="block">{line}</span>
        ))}
        {error ? <span role="alert" className="mt-3 block font-semibold text-danger">{error}</span> : null}
      </ConfirmDialog>
    </>
  );
}
