"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AuthCard, WireField } from "@/components/auth/AuthCard";
import { WirePassword } from "@/components/auth/WirePassword";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import type { AuthResponse } from "@/lib/contracts/auth";

/**
 * Frame 017 "เข้าสู่ระบบ": Email, Password, ยืนยัน, "ยังไม่มีบัญชี สร้างบัญชี", "ลืมรหัสผ่าน?". The reset by
 * e-mail OTP (018–020) is not built (design-todo H ❌), so "ลืมรหัสผ่าน?" says so instead of opening a page.
 */
export default function LoginPage() {
  const router = useRouter();
  const { setUser } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);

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
    <AuthCard
      title={t.auth.loginTitle}
      head={
        <>
          <span className="size-[50px] shrink-0 rounded-full bg-grey" aria-hidden="true" />
          <p className="font-semibold text-muted">{t.auth.guestName}</p>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="mx-auto mt-3 flex max-w-[416px] flex-col gap-3">
        <WireField label={t.auth.email} type="email" name="email" autoComplete="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <WirePassword label={t.auth.password} name="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <Button type="submit" size="lg" busy={busy} disabled={!email || !password} className="mx-auto mt-5 w-full max-w-[326px]">
          {busy ? t.auth.loginBusy : t.auth.confirm}
        </Button>
        <Link href="/register" className="mx-auto rounded-full px-3 py-1 text-center hover:bg-tint">
          {t.auth.noAccountLink}
        </Link>
        <button type="button" aria-expanded={forgot} onClick={() => setForgot((v) => !v)} className="mx-auto rounded-full px-3 py-1 hover:bg-tint">
          {t.auth.forgot}
        </button>
        {forgot ? <p role="status" className="text-center text-sm text-muted">{t.auth.forgotSoon}</p> : null}
      </form>
    </AuthCard>
  );
}
