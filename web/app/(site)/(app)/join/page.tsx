"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { joinPoolSchema, type JoinPoolResponse } from "@/lib/contracts/pools";
import { AuthCard } from "@/components/auth/AuthCard";
import { AvatarForm } from "@/components/auth/AvatarForm";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, ClientApiError, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";
import { useSession } from "@/lib/client/session";

/**
 * "เข้าบ้านเพิ่ม" (frame 021): my name on top, Code ห้อง, ไปต่อ. A พี่เทค code answers 400 AVATAR_REQUIRED,
 * so the same card turns into frame 022 (ตั้งรูป + ชื่ออวตาร, ยืนยัน) and joins with the avatar in one call:
 * nobody becomes a member until the avatar is accepted (409 AVATAR_NAME_TAKEN / _REVEALS → try another name).
 * Someone the admin removed gets 409 KICKED on both steps.
 */
export default function JoinPage() {
  const { user } = useSession();
  const { myPools } = useShell();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [needsAvatar, setNeedsAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join(body: { code: string; avatarName?: string; avatarKey?: string }) {
    const res = await api<JoinPoolResponse>("/api/pools/join", { method: "POST", body });
    await myPools.reload();
    router.push(`/pools/${res.pool.id}`);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = joinPoolSchema.safeParse({ code });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      await join(parsed.data);
    } catch (err) {
      const refused = err instanceof ClientApiError ? err.code : null;
      if (refused === "AVATAR_REQUIRED") setNeedsAvatar(true);
      else setError(refused === "KICKED" ? t.join.kicked : errorMessage(err));
      setBusy(false);
    }
  }

  const head = user ? (
    <>
      <Avatar name={user.nickname} avatarKey={user.photoKey} size={50} />
      <p className="font-semibold">{user.realName}</p>
    </>
  ) : null;

  if (needsAvatar) {
    return (
      <AuthCard head={head}>
        <h1 className="sr-only">{t.avatar.title}</h1>
        <AvatarForm note={t.avatar.joinNote} onSave={(v) => join({ code: code.trim(), ...v })} />
        <button type="button" onClick={() => setNeedsAvatar(false)} className="mx-auto mt-3 block rounded-full px-3 py-1 text-link hover:bg-tint">
          {t.common.back}
        </button>
      </AuthCard>
    );
  }

  return (
    <AuthCard head={head}>
      <h1 className="sr-only">{t.join.title}</h1>
      <form onSubmit={submit} noValidate className="mx-auto mt-10 flex max-w-[326px] flex-col items-stretch gap-5 text-center">
        <label className="flex flex-col gap-3">
          <span className="text-lg">{t.join.code}</span>
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABCD-EFGH"
            autoComplete="off"
            autoFocus
            aria-describedby="join-hint"
            className="rounded-full border border-line bg-page px-5 py-3 text-center text-xl font-semibold tracking-widest"
          />
          <span id="join-hint" className="text-sm text-muted">{t.join.codeHint}</span>
        </label>
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <Button type="submit" size="lg" busy={busy}>{t.join.next}</Button>
      </form>
    </AuthCard>
  );
}
