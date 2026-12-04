"use client";

import type { RevealResult } from "@/lib/contracts/reveal";
import { fullName } from "@/components/pool/MemberRow";
import { Avatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import { useResource } from "@/lib/client/useResource";
import { photoOf } from "@/lib/client/images";

type Pair = RevealResult["pairs"][number];

/**
 * "ผลเฉลย" after the end (owner 2026-12-05): every member sees the pairs as the admin sees the pairing board,
 * พี่ on the left with the avatar they used, their น้อง on the right with what each one guessed.
 */
export function RevealPairs({ poolId }: { poolId: number }) {
  const reveal = useResource<RevealResult>(`/api/pools/${poolId}/reveal`);
  const bySenior = new Map<number, Pair[]>();
  for (const p of reveal.data?.pairs ?? []) bySenior.set(p.senior.memberId, [...(bySenior.get(p.senior.memberId) ?? []), p]);

  return (
    <section aria-labelledby="result-title" className="mx-auto mt-10 flex w-full max-w-[636px] flex-col items-center gap-3">
      <h2 id="result-title" className="text-xl font-bold">{t.poolInfo.resultTitle}</h2>
      {reveal.error ? <ErrorBanner>{reveal.error.message}</ErrorBanner> : null}
      {reveal.loading ? <Spinner label={t.common.loading} /> : null}
      {reveal.data ? (
        <>
          <div className="grid w-full grid-cols-2 px-6 text-center text-lg" aria-hidden="true">
            <span>{t.role.SENIOR}</span>
            <span>{t.role.JUNIOR}</span>
          </div>
          <ul className="w-full divide-y divide-ink/70 rounded-[20px] bg-page px-4 py-2">
            {bySenior.size === 0 ? <li className="py-4 text-center text-muted">{t.poolInfo.resultNone}</li> : null}
            {[...bySenior.values()].map((rows) => (
              <li key={rows[0].senior.memberId} className="grid grid-cols-2 gap-x-4 py-2">
                <Row person={rows[0].senior} note={rows[0].senior.avatarName ? t.reveal.alias(rows[0].senior.avatarName) : null} />
                <ul>
                  {rows.map((p) => (
                    <li key={p.pairingId}>
                      <Row
                        person={p.junior}
                        note={p.guess ? (p.guess.correct ? t.reveal.guessRight : t.reveal.guessWrong(p.guess.guessed.nickname)) : t.reveal.noGuess}
                      />
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  );
}

function Row({ person, note }: { person: Pair["junior"]; note: string | null }) {
  return (
    <div className="flex min-h-[66px] items-center gap-3">
      <Avatar name={person.nickname} avatarKey={person.photoKey} url={photoOf(person)} size={44} />
      <span className="min-w-0 leading-snug">
        <span className="block font-semibold">{fullName(person)}</span>
        {note ? <span className="block text-sm text-muted">{note}</span> : null}
      </span>
    </div>
  );
}
