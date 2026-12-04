"use client";

import { useState } from "react";
import type { JoinCodes, RegenerateCodeInput, RegenerateCodeResponse } from "@/lib/contracts/pools";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { ConfirmDialog, CopyButton } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtCode } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";

type Role = RegenerateCodeInput["role"];

/** The two join codes (admins only), each can be replaced with a new one. */
export function JoinCodeCard({ codes, poolId }: { codes: JoinCodes; poolId: number }) {
  const { current } = useShell();
  const [asking, setAsking] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Role | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function renew(role: Role) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      await api<RegenerateCodeResponse>(`/api/pools/${poolId}/codes/regenerate`, { method: "POST", body: { role } });
      await current.reload();
      setDone(role);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  const rows = [
    { role: "SENIOR", label: t.house.seniorCode, code: codes.senior },
    { role: "JUNIOR", label: t.house.juniorCode, code: codes.junior },
  ] as const;

  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.house.codes}</h2>
      <p className="text-muted">{t.house.codesHint}</p>
      {error ? <div className="mt-3"><ErrorBanner>{error}</ErrorBanner></div> : null}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {rows.map(({ role, label, code }) => (
          <div key={role} className="rounded-control bg-page px-4 py-3">
            <p className="text-sm text-muted">{label}</p>
            <p className="text-[22px] font-bold tracking-widest">{fmtCode(code)}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <CopyButton value={fmtCode(code)} what={label} />
              <Button variant="ghost" onClick={() => setAsking(role)} aria-label={`${t.codes.renew} ${label}`}>
                {t.codes.renew}
              </Button>
            </div>
          </div>
        ))}
      </div>
      <p role="status" className={done ? "mt-3 font-semibold text-success" : "sr-only"}>{done ? t.codes.renewed(t.role[done]) : ""}</p>
      <ConfirmDialog
        open={asking !== null}
        title={asking ? t.codes.renewTitle(t.role[asking]) : ""}
        confirmLabel={t.codes.renew}
        busy={busy}
        onClose={() => setAsking(null)}
        onConfirm={() => asking && void renew(asking)}
      >
        {t.codes.renewBody}
      </ConfirmDialog>
    </Card>
  );
}
