"use client";

import { Card } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useSession } from "@/lib/client/session";

/** My houses (hub). F1 placeholder: F2 adds the list, create and join-with-code. */
export default function HubPage() {
  const { user } = useSession();
  return (
    <>
      <Card>
        <h1 className="text-[28px] font-bold leading-tight">{t.hub.title}</h1>
        <p className="mt-1 text-lg text-muted">{user ? t.hub.greeting(user.nickname) : null}</p>
      </Card>
      <Card>
        <p className="text-muted">{t.hub.soon}</p>
      </Card>
    </>
  );
}
