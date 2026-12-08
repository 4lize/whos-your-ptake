"use client";

import { useState } from "react";
import type { JoinCodes, RegenerateCodeInput, RegenerateCodeResponse } from "@/lib/contracts/pools";
import { CopyIcon } from "@/components/icons";
import { ErrorBanner } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Extras";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { fmtCode } from "@/lib/client/format";
import { useShell } from "@/lib/client/pool";

type Role = RegenerateCodeInput["role"];

function CopyCode({ value, what }: { value: string; what: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`${t.common.copy} ${what}`}
      title={copied ? t.common.copied : t.common.copy}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2000);
        } catch {
          /* clipboard blocked: the code is on screen */
        }
      }}
      className={`rounded-full p-1 transition-colors hover:bg-tint ${copied ? "text-success" : "text-ink"}`}
    >
      <CopyIcon size={16} />
      <span aria-live="polite" className="sr-only">{copied ? t.common.copied : ""}</span>
    </button>
  );
}

/**
 * Wireframe 004: "โค้ดสำหรับพี่เทค / น้องเทค" each in a grey pill with the copy icon (admins only).
 * Each code can be replaced with a new one.
 */
export function CodeRows({ codes, poolId }: { codes: JoinCodes; poolId: number }) {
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
    <div className="flex flex-col items-center gap-2">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      <dl className="grid grid-cols-[auto_auto_auto] items-center gap-x-3 gap-y-2">
        {rows.map(({ role, label, code }) => (
          <div key={role} className="contents">
            <dt className="text-right">{label}</dt>
            <dd className="flex items-center gap-2 rounded-control bg-page px-4 py-1.5 text-lg font-semibold tracking-wider">
              {fmtCode(code)}
              <CopyCode value={fmtCode(code)} what={label} />
            </dd>
            <dd>
              <button type="button" onClick={() => setAsking(role)} className="rounded-full px-2 py-1 text-sm font-semibold text-link hover:bg-tint">
                {t.codes.renew}
              </button>
            </dd>
          </div>
        ))}
      </dl>
      <p role="status" className={done ? "font-semibold text-success" : "sr-only"}>{done ? t.codes.renewed(t.role[done]) : ""}</p>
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
    </div>
  );
}
