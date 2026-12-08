"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { updateMeSchema, type AuthResponse, type UpdateMeInput, type UserView } from "@/lib/contracts/auth";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { Card, ErrorBanner } from "@/components/ui/Feedback";
import { ImagePicker } from "@/components/ui/ImagePicker";
import { TextField } from "@/components/ui/Field";
import { PresetPicker } from "@/components/ui/PresetPicker";
import { api } from "@/lib/client/api";
import { photoPresets } from "@/lib/client/avatars";
import { t } from "@/lib/client/copy";
import { photoOf, uploadError } from "@/lib/client/images";
import { actingRole } from "@/lib/client/members";
import { useSession } from "@/lib/client/session";
import { useShell } from "@/lib/client/pool";
import { PoolBadge } from "@/components/pool/PoolBadge";

export default function ProfileEditPage() {
  const { user } = useSession();
  // The (app) layout only renders pages once the user is known.
  return user ? (
    <div className="flex w-full max-w-[640px] flex-col gap-6">
      <ProfileForm key={user.id} user={user} />
      <HouseAvatars />
    </div>
  ) : null;
}

/** FYI #3: from the profile picture, the real profile above and each house's avatar here (frame 020). */
function HouseAvatars() {
  const { myPools } = useShell();
  const pools = myPools.data?.pools ?? [];
  if (pools.length === 0) return null;
  return (
    <Card>
      <h2 className="text-[22px] font-bold">{t.profileEdit.perHouse}</h2>
      <p className="mt-1 text-muted">{t.profileEdit.perHouseHint}</p>
      <ul className="mt-4 divide-y divide-line">
        {pools.map(({ pool, member }) => (
          <li key={pool.id} className="flex items-center gap-4 py-3">
            <PoolBadge name={pool.name} size={44} />
            <span className="min-w-0 flex-1 leading-snug">
              <span className="block font-semibold">{pool.name}</span>
              <span className="block text-sm text-muted">
                {t.role[member.role]}
                {member.role === "SENIOR" ? ` · ${member.avatarName ? `${t.house.alias}: ${member.avatarName}` : t.profileEdit.noAvatar}` : ""}
              </span>
            </span>
            {actingRole(member) === "SENIOR" ? (
              <Link href={`/pools/${pool.id}/avatar`} className="rounded-full px-4 py-2 font-semibold text-link hover:bg-tint">
                {t.profileEdit.editAvatar}
              </Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

const fields = (u: UserView) => ({ nickname: u.nickname, photoKey: u.photoKey, photoUrl: photoOf(u), contact1: u.contact1 ?? "", contact2: u.contact2 ?? "" });

/** `photoUrl` is not in the shared contract schema, so it travels beside the checked fields. */
type Patch = UpdateMeInput & { photoUrl?: string | null };

/** Only what differs from what the server has: PATCH /api/auth/me leaves the rest alone. */
function changes(form: ReturnType<typeof fields>, user: UserView): Patch {
  const patch: Patch = {};
  if (form.nickname.trim() !== user.nickname) patch.nickname = form.nickname.trim();
  if (form.photoKey !== user.photoKey) patch.photoKey = form.photoKey;
  // Sent whenever it differs, also as null: picking the preset I already had must drop the upload.
  if (form.photoUrl !== photoOf(user)) patch.photoUrl = form.photoUrl;
  if (form.contact1.trim() !== (user.contact1 ?? "")) patch.contact1 = form.contact1.trim() || null;
  if (form.contact2.trim() !== (user.contact2 ?? "")) patch.contact2 = form.contact2.trim() || null;
  return patch;
}

function ProfileForm({ user }: { user: UserView }) {
  const { setUser } = useSession();
  const [form, setForm] = useState(() => fields(user));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [uploading, setUploading] = useState(false);
  const patch = changes(form, user);
  const dirty = Object.keys(patch).length > 0;

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setSaved(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { photoUrl, ...rest } = patch;
    const parsed = updateMeSchema.safeParse(rest);
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      const res = await api<AuthResponse>("/api/auth/me", { method: "PATCH", body: photoUrl === undefined ? parsed.data : { ...parsed.data, photoUrl } });
      setUser(res.user);
      setForm(fields(res.user));
      setSaved(true);
    } catch (err) {
      setError(uploadError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <h1 className="text-[28px] font-bold leading-tight">{t.profileEdit.title}</h1>
      <p className="mt-1 text-muted">{t.profileEdit.subtitle}</p>
      <form onSubmit={submit} noValidate className="mt-5 flex flex-col gap-5">
        {error ? <ErrorBanner>{error}</ErrorBanner> : null}
        <div className="flex items-center gap-4">
          <Avatar name={form.nickname || "?"} avatarKey={form.photoKey} url={form.photoUrl} size={88} />
          <div className="min-w-0 leading-snug">
            <p className="break-words text-lg font-semibold">{user.realName}</p>
            <p className="break-all text-muted">{user.email}</p>
          </div>
        </div>
        <TextField label={t.auth.nickname} hint={t.profileEdit.nicknameHint} value={form.nickname} onChange={(e) => set("nickname", e.target.value)} maxLength={50} />
        <PresetPicker
          legend={t.profileEdit.photo}
          hint={t.profileEdit.photoHint}
          name="photoKey"
          presets={photoPresets}
          // no preset looks chosen while an uploaded picture is in use
          value={form.photoUrl ? "" : form.photoKey}
          onChange={(k) => {
            set("photoKey", k);
            set("photoUrl", null);
          }}
          none={{ label: t.profileEdit.noPhoto, preview: <Avatar name={form.nickname || "?"} size={56} /> }}
        />
        <ImagePicker
          legend={t.profileEdit.ownPhoto}
          hint={t.profileEdit.ownPhotoHint}
          url={form.photoUrl}
          onChange={(u) => set("photoUrl", u)}
          onBusy={setUploading}
        />
        <TextField label={t.auth.contact1} hint={t.profileEdit.contactHint} value={form.contact1} onChange={(e) => set("contact1", e.target.value)} maxLength={100} />
        <TextField label={t.auth.contact2} value={form.contact2} onChange={(e) => set("contact2", e.target.value)} maxLength={100} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" busy={busy} disabled={!dirty || uploading}>{t.common.save}</Button>
          <p role="status" className="font-semibold text-success">{saved ? t.profileEdit.saved : ""}</p>
        </div>
      </form>
    </Card>
  );
}
