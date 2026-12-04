"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { PasswordField } from "@/components/ui/PasswordField";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import type { AuthResponse } from "@/lib/contracts/auth";

export default function LoginPage() {
  const router = useRouter();
  const { setUser } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { user } = await api<AuthResponse>("/api/auth/login", { method: "POST", body: { email, password } });
      setUser(user);
      router.replace("/");
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-6 p-8">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">{t.auth.loginTitle}</h1>
        <p className="mt-2 text-muted">{t.auth.loginSubtitle}</p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <TextField
          label={t.auth.email}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <PasswordField
          label={t.auth.password}
          name="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <Button type="submit" size="lg" block busy={busy} disabled={!email || !password}>
          {busy ? t.auth.loginBusy : t.auth.loginSubmit}
        </Button>
      </form>

      <div className="flex flex-col items-center gap-1 border-t border-line pt-5 text-center">
        <p>
          {t.auth.noAccount}{" "}
          <Link href="/register" className="font-semibold text-link underline underline-offset-4">
            {t.auth.goRegister}
          </Link>
        </p>
        <p className="text-sm text-muted">{t.auth.forgotNote}</p>
      </div>
    </Card>
  );
}
