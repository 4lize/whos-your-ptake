"use client";

import { HouseForm } from "@/components/pool/HouseForm";
import { t } from "@/lib/client/copy";

/** "สร้างบ้าน" in the left bar (wireframe 004): the same house card; codes and pairing appear after saving. */
export default function CreatePage() {
  return (
    <section aria-label={t.hub.createTitle} className="w-full rounded-[24px] bg-surface px-5 py-12 shadow-card sm:px-10">
      <h1 className="sr-only">{t.hub.createTitle}</h1>
      <p className="mb-6 text-center text-muted">{t.hub.createHint}</p>
      <HouseForm pool={null} />
    </section>
  );
}
