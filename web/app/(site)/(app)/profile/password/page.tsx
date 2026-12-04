"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { PasswordField } from "@/components/ui/PasswordField";
import { api, ClientApiError, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/**
 * "Repassword" from the profile popup (FYI #3), while logged in: old + new password.
 * 🟡 Endpoint proposed to backend-4: POST /api/auth/password { currentPassword, newPassword } → 204.
 * Until it is live the page says so instead of failing. OTP by email (frame 018) is not built.
 */
export default function PasswordPage() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < 8) return setError(t.auth.passwordTooShort);
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      await api("/api/auth/password", { method: "POST", body: { currentPassword: current, newPassword: next } });
      setCurrent("");
      setNext("");
      setDone(true);
    } catch (err) {
      setError(err instanceof ClientApiError && (err.status === 404 || err.status === 405) ? t.password.soon : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="w-full max-w-[560px]">
      <h1 className="text-[28px] font-bold leading-tight">{t.password.title}</h1>
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <PasswordField label={t.password.current} value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        <PasswordField label={t.password.next} hint={t.password.nextHint} value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={busy} disabled={!current || !next}>{t.password.submit}</Button>
          <p role="status" className="font-semibold text-success">{done ? t.password.done : ""}</p>
        </div>
      </form>
    </Card>
  );
}
