"use client";

import Link from "next/link";
import type { MemberView } from "@/lib/contracts/pools";
import type { RevealResult } from "@/lib/contracts/reveal";
import { PairHeads, PairList, pairBox, PersonFace } from "@/components/pool/PairRows";
import { Avatar, StackedAvatar } from "@/components/ui/Avatar";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { t } from "@/lib/client/copy";
import type { LeftFlag } from "@/lib/client/members";
import { useResource } from "@/lib/client/useResource";
import { avatarPicOf, photoOf } from "@/lib/client/images";

type Pair = RevealResult["pairs"][number];
type Member = MemberView & LeftFlag;

/** What a card shows about someone; the flags come from the member list. */
type Face = {
  id: number;
  realName: string;
  nickname: string;
  photoKey: string | null;
  photoUrl: string | null;
  avatarName?: string | null;
  avatarKey?: string | null;
  avatarUrl?: string | null;
  isMe?: boolean;
  isAdmin?: boolean;
  left?: boolean;
};

const faceOf = (m: Member): Face => ({ ...m, photoUrl: photoOf(m), avatarUrl: avatarPicOf(m) });

/**
 * The house after the end (owner 2026-12-05): one list grouped by pairs, drawn like the admin's pairing
 * board. พี่ on the left with the avatar they used, their น้อง on the right with what each one guessed.
 * Everyone without a pair at the end comes below. Whoever left has a darkened picture and no link.
 */
export function RevealPairs({ poolId, members }: { poolId: number; members: Member[] }) {
  const reveal = useResource<RevealResult>(`/api/pools/${poolId}/reveal`);
  const byId = new Map(members.map((m) => [m.id, m]));
  const paired = new Set<number>();
  const bySenior = new Map<number, Pair[]>();
  for (const p of reveal.data?.pairs ?? []) {
    paired.add(p.senior.memberId).add(p.junior.memberId);
    bySenior.set(p.senior.memberId, [...(bySenior.get(p.senior.memberId) ?? []), p]);
  }

  /** A person in a pair: names and pictures as the reveal sends them, flags from the member list. */
  const inPair = (person: Pair["senior"] | Pair["junior"]): Face => {
    const m = byId.get(person.memberId);
    return { ...person, id: person.memberId, photoUrl: photoOf(person), avatarUrl: avatarPicOf(person), isMe: m?.isMe, isAdmin: m?.isAdmin, left: m?.left };
  };

  const rest = members.filter((m) => !paired.has(m.id));
  const observers = rest.filter((m) => m.role === "OBSERVER");
  const noPair = (role: Member["role"]) => rest.filter((m) => m.role === role);
  const card = (m: Member) => <Card poolId={poolId} person={faceOf(m)} />;

  return (
    <section aria-labelledby="result-title" className="mx-auto mt-10 flex w-full max-w-[636px] flex-col items-center gap-4">
      <h2 id="result-title" className="text-xl font-bold">{t.poolInfo.resultTitle}</h2>
      {reveal.error ? <ErrorBanner>{reveal.error.message}</ErrorBanner> : null}
      {reveal.loading ? <Spinner label={t.common.loading} /> : null}
      {reveal.data ? (
        <>
          <PairHeads />
          <PairList
            label={t.houseForm.pairs}
            empty={bySenior.size === 0 ? t.poolInfo.resultNone : null}
            groups={[...bySenior.values()].map((rows) => {
              const senior = inPair(rows[0].senior);
              return {
                key: senior.id,
                senior: <Card poolId={poolId} person={senior} note={senior.avatarName ? t.reveal.alias(senior.avatarName) : null} />,
                juniors: rows.map((p) => ({
                  key: p.pairingId,
                  node: (
                    <Card
                      poolId={poolId}
                      person={inPair(p.junior)}
                      note={p.guess ? (p.guess.correct ? t.reveal.guessRight : t.reveal.guessWrong(p.guess.guessed.nickname)) : t.reveal.noGuess}
                    />
                  ),
                })),
              };
            })}
          />

          {observers.length > 0 ? (
            <>
              <h3 className="mt-4 text-lg">{t.role.OBSERVER}</h3>
              <ul aria-label={t.role.OBSERVER} className={`${pairBox} grid gap-x-6 sm:grid-cols-2`}>
                {observers.map((m) => (
                  <li key={m.id}>{card(m)}</li>
                ))}
              </ul>
            </>
          ) : null}

          {noPair("SENIOR").length + noPair("JUNIOR").length > 0 ? (
            <>
              <h3 className="mt-4 text-lg">{t.poolInfo.noPairTitle}</h3>
              <div className={`${pairBox} grid gap-x-6 sm:grid-cols-2`}>
                {(["SENIOR", "JUNIOR"] as const).map((role) => (
                  <ul key={role} aria-label={`${t.poolInfo.noPairTitle} ${t.role[role]}`}>
                    {noPair(role).map((m) => (
                      <li key={m.id}>{card(m)}</li>
                    ))}
                  </ul>
                ))}
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function Card({ poolId, person, note }: { poolId: number; person: Face; note?: string | null }) {
  const back = { name: person.nickname, avatarKey: person.photoKey, url: person.photoUrl };
  // darken the picture only: the name stays readable (owner 2026-12-05)
  const picture = (
    <span className={`inline-flex shrink-0 ${person.left ? "brightness-[.35]" : ""}`}>
      {person.avatarName ? (
        <StackedAvatar size={50} back={back} front={{ name: person.avatarName, avatarKey: person.avatarKey, url: person.avatarUrl }} />
      ) : (
        <Avatar {...back} size={50} />
      )}
    </span>
  );
  const body = (
    <PersonFace picture={picture} person={person}>
      {person.isMe ? <span className="text-link"> · {t.house.you}</span> : null}
      {person.isAdmin ? <span className="block text-sm font-medium text-link">{t.role.admin}</span> : null}
      {note ? <span className="block text-sm font-medium text-muted">{note}</span> : null}
      {person.left ? <span className="sr-only"> ({t.poolInfo.leftHouse})</span> : null}
    </PersonFace>
  );
  const look = "flex min-h-[58px] items-center gap-[18px] rounded-control px-1 py-1";
  return (
    <div className="py-1">
      {person.left ? (
        <div title={t.poolInfo.leftHouse} className={look}>{body}</div>
      ) : (
        <Link href={`/pools/${poolId}/members/${person.id}`} title={t.profile.view(person.nickname)} className={`${look} hover:bg-surface`}>
          {body}
        </Link>
      )}
    </div>
  );
}
