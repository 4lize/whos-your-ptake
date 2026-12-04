"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { AuthCard, WireField } from "@/components/auth/AuthCard";
import { WirePassword } from "@/components/auth/WirePassword";
import { CheckFilledIcon } from "@/components/icons";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage, fieldErrors } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";
import { registerSchema, type AuthResponse } from "@/lib/contracts/auth";

type Form = { email: string; password: string; realName: string; nickname: string; contact1: string; contact2: string };
const empty: Form = { email: "", password: "", realName: "", nickname: "", contact1: "", contact2: "" };
const emailOk = (v: string) => z.email().safeParse(v.trim()).success;

/**
 * Frame 015 "สมัครสมาชิก": header row = picture + real name (typed right there), then ชื่อเล่น, Email (green
 * tick once it looks right), Password, two contact fields, ยืนยัน, "มีบัญชีอยู่แล้ว". Frame 016 (OTP) is not
 * built: e-mail sending needs a paid service (design-todo H ❌).
 */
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

  const display = form.realName.trim() || form.nickname.trim();
  return (
    <AuthCard
      title={t.auth.registerHeading}
      head={
        <>
          {display ? <Avatar name={form.nickname.trim() || display} size={50} /> : <span className="size-[50px] shrink-0 rounded-full bg-grey" aria-hidden="true" />}
          <div className="flex min-w-0 flex-1 flex-col">
            <label htmlFor="realName" className="sr-only">{t.auth.realName}</label>
            <input
              id="realName"
              name="realName"
              autoComplete="name"
              value={form.realName}
              onChange={set("realName")}
              placeholder={t.auth.realNamePlaceholder}
              aria-invalid={errors.realName ? true : undefined}
              className="w-full max-w-[320px] rounded-control border border-transparent bg-transparent px-2 py-1 font-bold placeholder:font-semibold placeholder:text-muted hover:border-line focus:border-line"
            />
            {errors.realName ? <p role="alert" className="px-2 text-sm font-medium text-danger">{errors.realName}</p> : null}
          </div>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="mx-auto mt-6 flex max-w-[416px] flex-col gap-3">
        <WireField label={t.auth.nickname} name="nickname" autoComplete="nickname" value={form.nickname} onChange={set("nickname")} error={errors.nickname} />
        <WireField
          label={t.auth.email}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          value={form.email}
          onChange={set("email")}
          error={errors.email}
          trailing={emailOk(form.email) ? <CheckFilledIcon size={18} className="mr-1.5 text-success" aria-label={t.auth.emailOk} /> : null}
        />
        <WirePassword label={t.auth.password} name="password" autoComplete="new-password" hint={t.auth.passwordHint} value={form.password} onChange={set("password")} error={errors.password} />
        <WireField label={t.auth.contactA} name="contact1" hint={t.auth.contactHint} value={form.contact1} onChange={set("contact1")} error={errors.contact1} />
        <WireField label={t.auth.contactB} name="contact2" value={form.contact2} onChange={set("contact2")} error={errors.contact2} />
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <Button type="submit" size="lg" busy={busy} className="mx-auto mt-5 w-full max-w-[326px]">
          {busy ? t.auth.registerBusy : t.auth.confirm}
        </Button>
        <Link href="/login" className="mx-auto rounded-full px-3 py-1 text-center hover:bg-tint">
          {t.auth.haveAccountLink}
        </Link>
      </form>
    </AuthCard>
  );
}
