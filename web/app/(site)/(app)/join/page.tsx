"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { joinPoolSchema, type JoinPoolResponse } from "@/lib/contracts/pools";
import { AuthCard } from "@/components/auth/AuthCard";
import { AvatarForm, type AvatarChoice } from "@/components/auth/AvatarForm";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, ClientApiError, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { avatarCopy } from "@/lib/client/copy-avatar";
import { useShell } from "@/lib/client/pool";
import { useSession } from "@/lib/client/session";
import { photoOf } from "@/lib/client/images";

/**
 * "เข้าบ้านเพิ่ม" (frame 021): my name on top, Code ห้อง, ไปต่อ. The first call sends `askAvatar`, so a พี่เทค code
 * answers 400 AVATAR_REQUIRED and the same card turns into frame 022 (ตั้งรูป + ชื่ออวตาร, ยืนยัน). Both fields are
 * optional there: the second call joins with what was chosen and the server picks the rest at random.
 * Nobody becomes a member before that call (409 AVATAR_NAME_TAKEN / _REVEALS → try another name).
 */
export default function JoinPage() {
  const { user } = useSession();
  const { myPools } = useShell();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [needsAvatar, setNeedsAvatar] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function join(body: { code: string; askAvatar?: boolean } & Partial<AvatarChoice>) {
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
      await join({ ...parsed.data, askAvatar: true });
    } catch (err) {
      const refused = err instanceof ClientApiError ? err.code : null;
      if (refused === "AVATAR_REQUIRED") setNeedsAvatar(true);
      else setError(errorMessage(err));
      setBusy(false);
    }
  }

  const head = user ? (
    <>
      <Avatar name={user.nickname} avatarKey={user.photoKey} url={photoOf(user)} size={50} />
      <p className="font-semibold">{user.realName}</p>
    </>
  ) : null;

  if (needsAvatar) {
    return (
      <AuthCard head={head}>
        <h1 className="sr-only">{t.avatar.title}</h1>
        <AvatarForm
          optional
          note={avatarCopy.joinNote}
          onSave={({ avatarName, ...picture }) => join({ code: code.trim(), ...picture, ...(avatarName ? { avatarName } : {}) })}
        />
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
