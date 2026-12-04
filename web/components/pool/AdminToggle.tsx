"use client";

import { useState } from "react";
import type { MemberView, UpdateMemberResponse } from "@/lib/contracts/pools";
import { ConfirmDialog } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/** Admin only: give or take the admin flag. Roles never change; a น้องเทค cannot be admin. */
export function AdminToggle({ member, poolId, onChanged }: { member: MemberView; poolId: number; onChanged: () => Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = member.isAdmin ? t.adminFlag.remove : t.adminFlag.make;

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      await api<UpdateMemberResponse>(`/api/pools/${poolId}/members/${member.id}`, { method: "PATCH", body: { isAdmin: !member.isAdmin } });
      await onChanged();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setOpen(false);
    }
  }

  return (
    <div className="flex shrink-0 flex-col items-end">
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${label} ${member.nickname}`}
        className="whitespace-nowrap rounded-full px-2 py-1 text-sm font-semibold text-link hover:bg-tint"
      >
        {label}
      </button>
      {error ? <p role="alert" className="max-w-48 text-right text-sm font-medium text-danger">{error}</p> : null}
      <ConfirmDialog
        open={open}
        title={member.isAdmin ? t.adminFlag.removeTitle(member.nickname) : t.adminFlag.makeTitle(member.nickname)}
        confirmLabel={label}
        busy={busy}
        onClose={() => setOpen(false)}
        onConfirm={() => void confirm()}
      >
        {!member.isAdmin ? t.adminFlag.makeBody : member.isMe ? t.adminFlag.removeSelfBody : t.adminFlag.removeBody}
      </ConfirmDialog>
    </div>
  );
}
