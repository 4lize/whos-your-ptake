"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { joinPoolSchema, type JoinPoolResponse } from "@/lib/contracts/pools";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { useShell } from "@/lib/client/pool";
import { useSession } from "@/lib/client/session";

/**
 * "เข้าบ้านเพิ่ม" (wireframe 019/021): my name on top, the room code, "ไปต่อ".
 * A พี่ then sets the avatar (022); the avatar-in-the-same-step version waits for backend-4.
 */
export default function JoinPage() {
  const { user } = useSession();
  const { myPools } = useShell();
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const parsed = joinPoolSchema.safeParse({ code });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      const res = await api<JoinPoolResponse>("/api/pools/join", { method: "POST", body: parsed.data });
      await myPools.reload();
      router.push(res.needsAvatar ? `/pools/${res.pool.id}/avatar` : `/pools/${res.pool.id}`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="join-title" className="w-full max-w-[610px] rounded-[24px] bg-surface px-6 pb-14 pt-6 shadow-card">
      <h1 id="join-title" className="sr-only">{t.join.title}</h1>
      {user ? (
        <div className="flex items-center gap-[18px]">
          <Avatar name={user.nickname} avatarKey={user.photoKey} size={50} />
          <p className="font-semibold">{user.realName}</p>
        </div>
      ) : null}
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
    </section>
  );
}
