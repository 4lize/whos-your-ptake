"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Field";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { PasswordField } from "@/components/ui/PasswordField";
import { api, errorMessage, fieldErrors } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import { registerSchema, type AuthResponse } from "@/lib/contracts/auth";

type Form = { email: string; password: string; realName: string; nickname: string; contact1: string; contact2: string };
const empty: Form = { email: "", password: "", realName: "", nickname: "", contact1: "", contact2: "" };

export default function RegisterPage() {
  const router = useRouter();
  const { setUser } = useSession();
  const [form, setForm] = useState<Form>(empty);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    if (errors[key]) setErrors((x) => ({ ...x, [key]: undefined }));
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);

    // Same zod schema the server uses (contracts), so the messages match.
    const parsed = registerSchema.safeParse({
      ...form,
      contact1: form.contact1.trim() || undefined,
      contact2: form.contact2.trim() || undefined,
    });
    if (!parsed.success) {
      const next: Partial<Record<keyof Form, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]) as keyof Form;
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    setBusy(true);
    try {
      const { user } = await api<AuthResponse>("/api/auth/register", { method: "POST", body: parsed.data });
      setUser(user);
      router.replace("/");
    } catch (err) {
      const fe = fieldErrors(err);
      if (Object.keys(fe).length) setErrors(fe as Partial<Record<keyof Form, string>>);
      else setError(errorMessage(err)); // e.g. 409 "อีเมลนี้ถูกใช้แล้ว"
      setBusy(false);
    }
  }

  return (
    <Card className="flex flex-col gap-6 p-8">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">{t.auth.registerTitle}</h1>
        <p className="mt-2 text-muted">{t.auth.registerSubtitle}</p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        <TextField
          label={t.auth.email}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={form.email}
          onChange={set("email")}
          error={errors.email}
          required
        />
        <PasswordField
          label={t.auth.password}
          name="password"
          autoComplete="new-password"
          hint={t.auth.passwordHint}
          value={form.password}
          onChange={set("password")}
          error={errors.password}
          required
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label={t.auth.realName}
            name="realName"
            autoComplete="name"
            value={form.realName}
            onChange={set("realName")}
            error={errors.realName}
            required
          />
          <TextField
            label={t.auth.nickname}
            name="nickname"
            autoComplete="nickname"
            value={form.nickname}
            onChange={set("nickname")}
            error={errors.nickname}
            required
          />
        </div>
        <TextField
          label={t.auth.contact1}
          hint={t.auth.contact1Hint}
          name="contact1"
          value={form.contact1}
          onChange={set("contact1")}
          error={errors.contact1}
        />
        <TextField label={t.auth.contact2} name="contact2" value={form.contact2} onChange={set("contact2")} error={errors.contact2} />

        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <Button type="submit" size="lg" block busy={busy}>
          {busy ? t.auth.registerBusy : t.auth.registerSubmit}
        </Button>
      </form>

      <p className="border-t border-line pt-5 text-center">
        {t.auth.haveAccount}{" "}
        <Link href="/login" className="font-semibold text-link underline underline-offset-4">
          {t.auth.goLogin}
        </Link>
      </p>
    </Card>
  );
}
