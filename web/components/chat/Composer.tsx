"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { sendMessageSchema, type MessageView, type SendMessageResponse } from "@/lib/contracts/rooms";
import { BagIcon, SendIcon, WhisperIcon } from "@/components/icons";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";
import { TasksPopover, type Tasks } from "./DirectExtras";

type Extra =
  | { kind: "whisper"; forSenior: boolean } // pair room (frame 005): the shushing face
  | { kind: "tasks"; tasks: Tasks; onChanged: () => Promise<void> } // พี่↔พี่ real-name room (frames 008/009): the bag
  | { kind: "none" };

const roundBtn = "inline-flex size-[70px] shrink-0 items-center justify-center rounded-full bg-tint text-ink hover:brightness-95";

/**
 * Message box of frames 005–009: [left button] [light-blue pill] [send]. Whisper is per message: the
 * shushing face opens the frame-005 bubble, "กระซิบ สำหรับข้อความนี้" turns the box dashed (#15), and after
 * sending it goes back to normal (spec 5.1).
 */
export function Composer({ roomId, extra, onSent }: { roomId: number; extra: Extra; onSent: (m: MessageView) => void }) {
  const [body, setBody] = useState("");
  const [whisper, setWhisper] = useState(false);
  const [pop, setPop] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canWhisper = extra.kind === "whisper";
  const whispering = canWhisper && whisper;
  const input = useRef<HTMLTextAreaElement>(null);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (busy || !body.trim()) return;
    const parsed = sendMessageSchema.safeParse({ body, isWhisper: whispering });
    if (!parsed.success) return setError(parsed.error.issues[0].message);
    setBusy(true);
    setError(null);
    try {
      const res = await api<SendMessageResponse>(`/api/rooms/${roomId}/messages`, { method: "POST", body: parsed.data });
      onSent(res.message);
      setBody("");
      setWhisper(false);
    } catch (err) {
      setError(errorMessage(err)); // keep what was typed
    } finally {
      setBusy(false);
    }
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter is a new line. Never send while an input method is composing.
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  }

  let left: ReactNode = null;
  if (extra.kind === "whisper") {
    left = (
      <Popped
        open={pop}
        onClose={() => setPop(false)}
        bubble={
          <div className="w-[266px] rounded-[20px] bg-surface px-5 pb-4 pt-5 text-center shadow-float ring-1 ring-line">
            <p className="leading-snug">{t.chat.whisperTipTitle}</p>
            <p className="mt-4 leading-snug">{extra.forSenior ? t.chat.whisperTipSenior : t.chat.whisperTipWhy}</p>
            <button
              type="button"
              onClick={() => {
                setWhisper(true);
                setPop(false);
                input.current?.focus();
              }}
              className="mt-2 min-h-10 w-full rounded-full bg-success px-4 font-bold text-white hover:brightness-110"
            >
              {t.chat.whisperThis}
            </button>
          </div>
        }
      >
        <button
          type="button"
          aria-label={whispering ? t.chat.whisperCancel : t.chat.whisper}
          aria-pressed={whispering}
          aria-expanded={pop}
          onClick={() => (whispering ? setWhisper(false) : setPop((v) => !v))}
          className={`${roundBtn} ${whispering ? "bg-whisper-fg text-white" : ""}`}
        >
          <WhisperIcon size={44} />
        </button>
      </Popped>
    );
  } else if (extra.kind === "tasks") {
    left = (
      <Popped open={pop} onClose={() => setPop(false)} bubble={<TasksPopover tasks={extra.tasks} onChanged={extra.onChanged} />}>
        <button type="button" aria-label={t.chat.missionsButton} aria-expanded={pop} onClick={() => setPop((v) => !v)} className={roundBtn}>
          <BagIcon size={44} />
        </button>
      </Popped>
    );
  }

  return (
    <form onSubmit={send} className="flex flex-col gap-2 px-[35px] pb-7 pt-3">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {whispering ? (
        <p className="text-sm font-semibold text-whisper-fg">
          {t.chat.whisperOn} · {t.chat.whisperHelp}
        </p>
      ) : null}
      <div className="flex items-end gap-[31px]">
        {left}
        <textarea
          ref={input}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKey}
          rows={1}
          maxLength={2000}
          aria-label={t.chat.placeholder}
          placeholder={whispering ? t.chat.whisperPlaceholder : t.chat.placeholder}
          className={`max-h-40 min-h-[70px] min-w-0 flex-1 resize-none rounded-[20px] px-6 py-[22px] [field-sizing:content] ${
            whispering ? "border-2 border-dashed border-whisper-line bg-whisper-bg" : "border-2 border-transparent bg-[#e9f3fd]"
          }`}
        />
        <button type="submit" aria-label={t.chat.send} disabled={busy || !body.trim()} className={`${roundBtn} disabled:opacity-60`}>
          <SendIcon size={44} />
        </button>
      </div>
    </form>
  );
}

/** A speech bubble that sits above its button (frames 005, 008, 009). Esc or a click outside closes it. */
function Popped({ open, onClose, bubble, children }: { open: boolean; onClose: () => void; bubble: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const click = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const key = (e: globalThis.KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", click);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mousedown", click);
      document.removeEventListener("keydown", key);
    };
  }, [open, onClose]);
  return (
    <div ref={box} className="relative shrink-0">
      {open ? (
        <div className="absolute bottom-[calc(100%+20px)] left-0 z-20 max-h-[60vh] overflow-y-auto rounded-[20px]">
          {bubble}
        </div>
      ) : null}
      {children}
    </div>
  );
}
