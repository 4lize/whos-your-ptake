"use client";

import { useState } from "react";
import type { PoolDetailResponse } from "@/lib/contracts/pools";
import { AuthCard } from "@/components/auth/AuthCard";
import { AvatarForm } from "@/components/auth/AvatarForm";
import { PoolGate } from "@/components/pool/PoolGate";
import { Avatar } from "@/components/ui/Avatar";
import { Card } from "@/components/ui/Feedback";
import { EmptyState } from "@/components/ui/Extras";
import { api } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { actingRole } from "@/lib/client/members";
import { useShell } from "@/lib/client/pool";
import { avatarPicOf } from "@/lib/client/images";

/**
 * Avatar of this house, opened from the top-right profile (frame 020 "ข้าม ถ้ากดมาจาก Profile ขวาบน": no code step,
 * straight to the 022 card). Editable in any phase (backend 936602e).
 */
export default function AvatarPage() {
  return <PoolGate>{(detail, poolId) => <AvatarSetup key={poolId} detail={detail} poolId={poolId} />}</PoolGate>;
}

function AvatarSetup({ detail: { member }, poolId }: { detail: PoolDetailResponse; poolId: number }) {
  const { current } = useShell();
  const [saved, setSaved] = useState(false);

  // The server refuses the edit for a พี่ with no pair after the start, so say why instead of showing the form.
  if (actingRole(member) !== "SENIOR") {
    return (
      <Card>
        {member.role === "SENIOR" ? <p className="px-4 py-8 text-center text-muted">{t.idle}</p> : <EmptyState title={t.avatar.seniorOnly} />}
      </Card>
    );
  }

  return (
    <AuthCard
      head={
        <>
          <Avatar name={member.avatarName ?? "?"} avatarKey={member.avatarKey} url={avatarPicOf(member)} size={50} />
          <p className="font-semibold">{member.avatarName ?? t.chat.anonymousSenior}</p>
        </>
      }
    >
      <h1 className="sr-only">{t.avatar.title}</h1>
      <AvatarForm
        initialName={member.avatarName ?? ""}
        initialKey={member.avatarKey}
        initialUrl={avatarPicOf(member)}
        note={t.avatar.subtitle}
        onSave={async (v) => {
          setSaved(false);
          await api(`/api/pools/${poolId}/members/me`, { method: "PATCH", body: v });
          await current.reload();
          setSaved(true);
        }}
      />
      {saved ? <p role="status" className="mt-3 text-center font-semibold text-success">{t.avatar.saved}</p> : null}
    </AuthCard>
  );
}
