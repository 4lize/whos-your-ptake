"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import { sendMessageSchema, type MessageView, type SendMessageResponse } from "@/lib/contracts/rooms";
import { SendIcon, WhisperIcon } from "@/components/icons";
import { IconButton } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/Feedback";
import { api, errorMessage } from "@/lib/client/api";
import { t } from "@/lib/client/copy";

/** Message box. Whisper is per message: after sending, we go back to normal mode (spec 5.1). */
export function Composer({ roomId, canWhisper, onSent }: { roomId: number; canWhisper: boolean; onSent: (m: MessageView) => void }) {
  const [body, setBody] = useState("");
  const [whisper, setWhisper] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e?: FormEvent) {
    e?.preventDefault();
    if (busy || !body.trim()) return;
    const parsed = sendMessageSchema.safeParse({ body, isWhisper: canWhisper && whisper });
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

  return (
    <form onSubmit={send} className="flex flex-col gap-2 border-t border-line p-3">
      {error ? <ErrorBanner>{error}</ErrorBanner> : null}
      {canWhisper && whisper ? (
        <p className="rounded-control border border-dashed border-whisper-line bg-whisper-bg px-4 py-2 text-sm text-whisper-fg">
          <strong>{t.chat.whisperOn}</strong> · {t.chat.whisperHelp}
        </p>
      ) : null}
      <div className="flex items-end gap-2">
        {canWhisper ? (
          <IconButton label={t.chat.whisper} aria-pressed={whisper} onClick={() => setWhisper((v) => !v)} className={whisper ? "bg-whisper-fg text-white hover:bg-whisper-fg" : "bg-page"}>
            <WhisperIcon size={26} />
          </IconButton>
        ) : null}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={onKey}
          rows={1}
          maxLength={2000}
          aria-label={t.chat.placeholder}
          placeholder={canWhisper && whisper ? t.chat.whisperPlaceholder : t.chat.placeholder}
          className={`max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-card px-4 py-2 [field-sizing:content] ${
            canWhisper && whisper ? "border border-dashed border-whisper-line bg-whisper-bg" : "border border-transparent bg-page"
          }`}
        />
        <IconButton label={t.chat.send} type="submit" disabled={busy || !body.trim()} className="bg-brand text-white hover:bg-brand-hover disabled:bg-grey disabled:text-muted">
          <SendIcon size={24} />
        </IconButton>
      </div>
    </form>
  );
}
