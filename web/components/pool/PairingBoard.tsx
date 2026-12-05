"use client";

import { useState, type DragEvent, type ReactNode } from "react";
import type { MemberView, PoolView } from "@/lib/contracts/pools";
import type { PairingTable, PairingView } from "@/lib/contracts/pairings";
import { Avatar } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { CardMenu } from "@/components/ui/CardMenu";
import { ErrorBanner, Spinner } from "@/components/ui/Feedback";
import { ConfirmDialog } from "@/components/ui/Extras";
import { AdminToggle } from "./AdminToggle";
import { fullName } from "./MemberRow";
import { PairHeads, PairList, pairBox as box, PersonFace } from "./PairRows";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { adminMoveError, kickMember, moveMember, type BaseRole } from "@/lib/client/members";
import { useShell } from "@/lib/client/pool";
import { useResource } from "@/lib/client/useResource";
import { photoOf } from "@/lib/client/images";

/** Where a card is now, and where it can be dropped. */
type Box = "PAIR" | "UNPAIRED" | "OBSERVER";
type Target = "UNPAIRED" | "OBSERVER" | "KICK";
/** PAIR = a card dropped on a person in the pairs list: `pair` says who ends up together. */
type Pair = { senior: MemberView; junior: MemberView };
type Move = { member: MemberView; from: Box; target: Target | "PAIR"; pair?: Pair };

/** One พี่ can look after several น้อง: group the flat list by พี่. */
function bySenior(pairings: PairingView[]) {
  const map = new Map<number, { senior: MemberView; rows: PairingView[] }>();
  for (const p of pairings) {
    const g = map.get(p.senior.id) ?? { senior: p.senior, rows: [] };
    g.rows.push(p);
    map.set(p.senior.id, g);
  }
  return [...map.values()];
}

const baseOf = (m: MemberView & BaseRole) => (m.baseRole === "SENIOR" || m.baseRole === "JUNIOR" ? m.baseRole : null);

/** What the confirm dialog says: which pair ends, what happens to the chat, where everyone lands. */
function consequences({ member, target }: Move, pairings: PairingView[], started: boolean): string[] {
  const mine = pairings.filter((p) => p.senior.id === member.id || p.junior.id === member.id);
  const lines: string[] = [];
  if (mine.length > 0) {
    const senior = mine[0].senior;
    const juniors = mine.map((p) => p.junior.nickname).join(", ");
    const iAmSenior = senior.id === member.id;
    // a พี่ with other น้อง stays paired with them when only this น้อง is moved
    const seniorKeepsOthers = !iAmSenior && pairings.some((p) => p.senior.id === senior.id && p.junior.id !== member.id);
    const partner = iAmSenior ? `น้อง ${juniors}` : `พี่ ${senior.nickname}`;
    lines.push(t.board.pairEnds(senior.nickname, juniors), started ? t.board.chatKept : t.board.chatIfAny);
    if (target === "UNPAIRED") {
      if (seniorKeepsOthers) lines.push(t.board.backToUnpaired(member.nickname), t.board.staysPaired(senior.nickname));
      else lines.push(t.board.everyoneUnpaired);
    } else {
      if (target === "OBSERVER") lines.push(t.board.observerNote(member.nickname));
      lines.push(seniorKeepsOthers ? t.board.staysPaired(senior.nickname) : t.board.goesUnpaired(partner));
    }
  } else if (target === "UNPAIRED") {
    lines.push(t.board.backToUnpaired(member.nickname));
  } else if (target === "OBSERVER") {
    lines.push(t.board.observerNote(member.nickname));
  }
  // after the start, whoever lands in ยังไม่จับคู่ keeps only observer rights
  const someoneUnpaired = target === "UNPAIRED" || (mine.length > 0 && !(member.role === "JUNIOR" && pairings.filter((p) => p.senior.id === mine[0].senior.id).length > 1));
  if (started && someoneUnpaired) lines.push(t.board.idleRights);
  if (target === "KICK") lines.push(t.board.kickKeeps, t.board.kickCanReturn);
  return lines;
}

/** What the confirm dialog says for a pairing by drag: the new pair, and the old pair of the น้อง if any. */
function pairLines({ senior, junior }: Pair, pairings: PairingView[], started: boolean): string[] {
  const lines = [t.board.pairMade(senior.nickname, junior.nickname)];
  const old = pairings.find((p) => p.junior.id === junior.id);
  if (old) {
    lines.push(t.board.pairEnds(old.senior.nickname, junior.nickname), started ? t.board.chatKept : t.board.chatIfAny);
    const oldKeepsOthers = pairings.some((p) => p.senior.id === old.senior.id && p.junior.id !== junior.id);
    if (!oldKeepsOthers && old.senior.id !== senior.id) lines.push(t.board.goesUnpaired(`พี่ ${old.senior.nickname}`));
  }
  return lines;
}

const titles: Record<Target, (n: string) => string> = {
  UNPAIRED: t.board.unpairedTitle,
  OBSERVER: t.board.observerTitle,
  KICK: t.board.kickTitle,
};

/**
 * Wireframe 004 below the house form: "สุ่มจับคู่ใหม่", the pairs (พี่ | น้อง), ผู้สังเกตการณ์ (never
 * drawn in a random pairing, FYI #13) and ยังไม่จับคู่ (พี่ | น้อง). An unpaired น้อง can be paired by
 * hand from its row. Owner 2026-12-05: moving someone out of a pair is a drag (to ยังไม่จับคู่, to
 * ผู้สังเกตการณ์ or to "นำออกจากบ้าน"), always with a confirm; the ••• on each card does the same for
 * touch and keyboard. Admin flags sit on พี่ and observer rows. Owner 2026-12-05 (later): a drag can also
 * pair: drop a น้อง on a พี่ in the pairs list, or a พี่ on a น้อง (a paired น้อง moves to the new พี่).
 */
export function PairingBoard({ pool, poolId }: { pool: PoolView; poolId: number }) {
  const base = `/api/pools/${poolId}`;
  const { current, myPools } = useShell();
  const table = useResource<PairingTable>(`${base}/pairings`);
  const members = useResource<{ members: MemberView[] }>(`${base}/members`);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [random, setRandom] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [drag, setDrag] = useState<{ member: MemberView; from: Box } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const revealed = pool.phase === "REVEALED";
  const started = pool.phase !== "UPCOMING";
  const all = members.data?.members ?? [];
  const seniors = all.filter((m) => m.role === "SENIOR");
  const observers = all.filter((m) => m.role === "OBSERVER");
  const pairings = table.data?.pairings ?? [];
  const reload = () => Promise.all([table.reload(), members.reload(), current.reload(), myPools.reload()]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setDone("");
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      await reload();
      setBusy(false);
      setRandom(false);
    }
  }

  // ---------- moving and removing ----------

  /** Not onto the box you are in, and never kick yourself. Moves work in every phase, reveal included. */
  const canDrop = (m: MemberView, from: Box, target: Target) => (target === "KICK" ? !m.isMe : target !== from);

  function ask(member: MemberView, from: Box, target: Target | "PAIR", pair?: Pair) {
    setMoveError(null);
    setDone("");
    setMove({ member, from, target, pair });
  }

  async function confirmMove() {
    if (!move) return;
    const { member, target } = move;
    setBusy(true);
    setMoveError(null);
    try {
      // จับคู่ใช้ POST /pairings ตัวเดียวกับช่อง "จับคู่กับพี่": ถ้าน้องมีคู่อยู่ server ปิดคู่เดิมให้ในขั้นเดียว
      if (target === "KICK") await kickMember(poolId, member.id);
      else if (target === "PAIR") await api(`${base}/pairings`, { method: "POST", body: { seniorId: move.pair!.senior.id, juniorId: move.pair!.junior.id } });
      else await moveMember(poolId, member.id, target);
      await reload();
      setMove(null);
      setDone(
        target === "KICK"
          ? t.board.kicked(member.nickname)
          : target === "PAIR"
            ? t.board.paired(move.pair!.senior.nickname, move.pair!.junior.nickname)
            : t.board.moved(member.nickname),
      );
    } catch (err) {
      setMoveError(adminMoveError(err, member, move.from === "PAIR")); // the dialog stays open with the reason
      await reload();
    } finally {
      setBusy(false);
    }
  }

  const endDrag = () => {
    setDrag(null);
    setOver(null);
  };

  /** Native HTML5 drop target; `look` is the highlight while a card that may land here is in the air. */
  function zone(key: string, ok: boolean, land: () => void) {
    return {
      look: !ok ? "" : over === key ? "outline-2 outline-brand outline-solid !bg-tint" : "outline-2 outline-brand outline-dashed",
      handlers: {
        onDragOver: (e: DragEvent) => {
          if (!ok) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "move";
          setOver(key);
        },
        onDragLeave: (e: DragEvent) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o === key ? null : o));
        },
        onDrop: (e: DragEvent) => {
          if (!ok || !drag) return;
          e.preventDefault();
          land();
          endDrag();
        },
      },
    };
  }

  const dropZone = (target: Target) => zone(target, !!drag && canDrop(drag.member, drag.from, target), () => drag && ask(drag.member, drag.from, target));

  /**
   * A person in the pairs list as a drop target: a พี่ takes a dragged น้อง, a น้อง takes a dragged พี่.
   * Not after the reveal (same as the "จับคู่กับพี่" select), not observers, not a pair that already exists.
   */
  function dropOn(partner: MemberView, node: ReactNode) {
    const m = drag?.member;
    const pair: Pair | null =
      m && (m.role === "SENIOR" || m.role === "JUNIOR") && m.role !== partner.role
        ? m.role === "SENIOR" ? { senior: m, junior: partner } : { senior: partner, junior: m }
        : null;
    const ok = !revealed && !!pair && !pairings.some((p) => p.senior.id === pair.senior.id && p.junior.id === pair.junior.id);
    const z = zone(`PAIR-${partner.id}`, ok, () => drag && pair && ask(drag.member, drag.from, "PAIR", pair));
    return (
      <div {...z.handlers} data-drop={`PAIR-${partner.id}`} className={`rounded-control ${z.look}`}>
        {node}
      </div>
    );
  }

  const unpairedZone = dropZone("UNPAIRED");
  const observerZone = dropZone("OBSERVER");
  const kickZone = dropZone("KICK");

  /**
   * One member card: picture + name (the drag handle) with ••• beside it; admin flag or "จับคู่กับพี่"
   * sits under the name so the card stays readable in the narrow two-column boxes.
   */
  function card(m: MemberView, from: Box, extra?: ReactNode) {
    return (
      <div className="py-1">
        <div className="flex min-h-[58px] items-center gap-1">
          <div
            draggable={!busy}
            data-member={m.id}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", String(m.id));
              e.dataTransfer.effectAllowed = "move";
              setDrag({ member: m, from });
            }}
            onDragEnd={endDrag}
            className={`flex min-w-0 flex-1 cursor-grab select-none items-center gap-[18px] rounded-control px-1 py-1 hover:bg-surface active:cursor-grabbing [&_img]:pointer-events-none ${
              drag?.member.id === m.id ? "opacity-50" : ""
            }`}
          >
            <PersonFace picture={<Avatar name={m.nickname} avatarKey={m.photoKey} url={photoOf(m)} size={50} />} person={m}>
              {/* in the observer box, say which side they go back to */}
              {from === "OBSERVER" && baseOf(m) ? <span className="block text-sm font-medium text-muted">{t.role[baseOf(m)!]}</span> : null}
              {m.isAdmin ? <span className="block text-sm font-medium text-link">{t.role.admin}</span> : null}
            </PersonFace>
          </div>
          <CardMenu
            label={t.board.menu(fullName(m))}
            actions={[
              { label: t.board.toUnpaired, disabled: busy || !canDrop(m, from, "UNPAIRED"), onSelect: () => ask(m, from, "UNPAIRED") },
              { label: t.board.toObserver, disabled: busy || !canDrop(m, from, "OBSERVER"), onSelect: () => ask(m, from, "OBSERVER") },
              { label: m.isMe ? t.board.kickSelf : t.board.kick, danger: true, disabled: busy || m.isMe, onSelect: () => ask(m, from, "KICK") },
            ]}
          />
        </div>
        {extra ? <div className="flex items-start pl-[64px]">{extra}</div> : null}
      </div>
    );
  }

  const flag = (m: MemberView) => (m.role !== "JUNIOR" ? <AdminToggle member={m} poolId={poolId} onChanged={reload} /> : null);
  const pairTo = (junior: MemberView) =>
    revealed || seniors.length === 0 ? null : (
      <select
        aria-label={`${t.houseForm.pairWith} ${fullName(junior)}`}
        value=""
        disabled={busy}
        onChange={(e) => {
          const seniorId = Number(e.target.value);
          if (seniorId) void run(() => api(`${base}/pairings`, { method: "POST", body: { seniorId, juniorId: junior.id } }));
        }}
        className="max-w-40 rounded-full border border-line bg-surface px-3 py-1.5 text-sm font-semibold text-link"
      >
        <option value="">{t.houseForm.pairWith}</option>
        {seniors.map((s) => (
          <option key={s.id} value={s.id}>{s.nickname}</option>
        ))}
      </select>
    );

  return (
    <section aria-labelledby="pairs-title" className="flex w-full max-w-[636px] flex-col items-center gap-4">
      <h2 id="pairs-title" className="sr-only">{t.houseForm.pairs}</h2>
      <Button variant="secondary" disabled={pool.phase !== "UPCOMING" || busy} onClick={() => setRandom(true)}>
        {t.houseForm.random}
      </Button>
      {pool.phase !== "UPCOMING" ? <p className="-mt-2 text-sm text-muted">{t.admin.randomLocked}</p> : null}
      <p className="text-center text-sm text-muted">
        <span className="pointer-coarse:hidden">{t.board.hint}</span>
        <span className="hidden pointer-coarse:inline">{t.board.hintTouch}</span>
      </p>
      <p role="status" className="font-semibold text-success empty:hidden">{done}</p>
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {table.error ? <ErrorBanner>{table.error.message}</ErrorBanner> : null}
      {table.loading || members.loading ? <Spinner label={t.common.loading} /> : null}

      <PairHeads />
      <PairList
        label={t.houseForm.pairs}
        empty={table.data && pairings.length === 0 ? t.admin.noPairs : null}
        groups={bySenior(pairings).map(({ senior, rows }) => ({
          key: senior.id,
          senior: dropOn(senior, card(senior, "PAIR", flag(senior))),
          juniors: rows.map((p) => ({ key: p.id, node: dropOn(p.junior, card(p.junior, "PAIR")) })),
        }))}
      />

      <h3 className="mt-4 text-lg">{t.admin.observers}</h3>
      <div {...observerZone.handlers} data-drop="OBSERVER" className={`${box} min-h-[86px] ${observerZone.look}`}>
        <ul aria-label={t.admin.observers} className="grid gap-x-6 sm:grid-cols-2">
          {observers.length === 0 ? <li className="py-4 text-center text-muted sm:col-span-2">{t.house.nobody}</li> : null}
          {observers.map((m) => (
            <li key={m.id}>{card(m, "OBSERVER", flag(m))}</li>
          ))}
        </ul>
      </div>

      <h3 className="mt-4 text-lg">{t.houseForm.unpaired}</h3>
      <div {...unpairedZone.handlers} data-drop="UNPAIRED" className={`${box} grid min-h-[86px] gap-x-3 sm:grid-cols-2 sm:divide-x sm:divide-ink/70 ${unpairedZone.look}`}>
        <ul aria-label={t.admin.unpairedSeniors}>
          {table.data?.unpairedSeniors.length === 0 ? <li className="py-4 text-center text-muted">{t.house.nobody}</li> : null}
          {table.data?.unpairedSeniors.map((m) => (
            <li key={m.id}>{card(m, "UNPAIRED", flag(m))}</li>
          ))}
        </ul>
        <ul aria-label={t.admin.unpairedJuniors} className="sm:pl-3">
          {table.data?.unpairedJuniors.length === 0 ? <li className="py-4 text-center text-muted">{t.house.nobody}</li> : null}
          {table.data?.unpairedJuniors.map((m) => (
            <li key={m.id}>{card(m, "UNPAIRED", pairTo(m))}</li>
          ))}
        </ul>
      </div>

      {/* while a card is in the air it sticks to the bottom of the screen, so it can be reached from the top
          of a long board; phones use ••• instead */}
      <div
        {...kickZone.handlers}
        data-drop="KICK"
        className={`${drag ? "sticky bottom-3 z-10 shadow-float" : ""} mt-2 flex min-h-16 w-full items-center justify-center rounded-[20px] border-2 border-dashed border-danger bg-danger-bg px-4 py-3 text-center font-semibold text-danger pointer-coarse:hidden ${
          drag && drag.member.isMe ? "opacity-70" : over === "KICK" ? "outline-4 outline-solid outline-danger" : ""
        }`}
      >
        {drag?.member.isMe ? t.board.kickZoneSelf : t.board.kickZone}
      </div>

      <ConfirmDialog
        open={random}
        title={t.admin.randomConfirmTitle}
        confirmLabel={t.houseForm.random}
        busy={busy}
        onClose={() => setRandom(false)}
        onConfirm={() => void run(() => api(`${base}/pairings/random`, { method: "POST" }))}
      >
        {t.admin.randomConfirmBody}
      </ConfirmDialog>
      <ConfirmDialog
        open={move !== null}
        title={!move ? "" : move.target === "PAIR" ? t.board.pairTitle(move.pair!.senior.nickname, move.pair!.junior.nickname) : titles[move.target](move.member.nickname)}
        confirmLabel={move?.target === "KICK" ? t.board.kick : move?.target === "PAIR" ? t.board.confirmPair : t.board.confirmMove}
        danger={move?.target === "KICK"}
        busy={busy}
        onClose={() => setMove(null)}
        onConfirm={() => void confirmMove()}
      >
        {move ? (move.pair ? pairLines(move.pair, pairings, started) : consequences(move, pairings, started)).map((line) => <span key={line} className="mt-1 block">{line}</span>) : null}
        {moveError ? <span role="alert" className="mt-3 block font-semibold text-danger">{moveError}</span> : null}
      </ConfirmDialog>
    </section>
  );
}
