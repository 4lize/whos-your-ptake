"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { MessagesResponse, MessageView } from "@/lib/contracts/rooms";
import { api, ClientApiError } from "./api";

const POLL_MS = 3000;

/** Merge by id: polling can return a message we already have (the one we just sent). */
function merge(old: MessageView[], incoming: MessageView[]) {
  if (incoming.length === 0) return old;
  const byId = new Map(old.map((m) => [m.id, m]));
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

/**
 * Messages of one open room: first the latest 30, then every 3 s only what is newer
 * (`?after=<last id>`), paused while the tab is hidden (spec §6.4).
 * The component is keyed by roomId, so the state never mixes two rooms.
 */
export function useMessages(roomId: number) {
  const [messages, setMessages] = useState<MessageView[] | null>(null);
  const [error, setError] = useState<ClientApiError | null>(null);
  const lastId = useRef<number | null>(null);

  const add = useCallback((incoming: MessageView[]) => {
    const newest = incoming.at(-1)?.id;
    if (newest) lastId.current = Math.max(lastId.current ?? 0, newest);
    setMessages((old) => merge(old ?? [], incoming));
  }, []);

  useEffect(() => {
    let alive = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight || document.visibilityState !== "visible") return;
      inFlight = true;
      try {
        const query = lastId.current ? `?after=${lastId.current}` : "";
        const res = await api<MessagesResponse>(`/api/rooms/${roomId}/messages${query}`);
        if (!alive) return;
        add(res.messages);
        setError(null);
      } catch (err) {
        if (alive && err instanceof ClientApiError) {
          setError(err);
          if (err.status === 404) setMessages([]); // access lost: drop what we showed
        }
      } finally {
        inFlight = false;
      }
    };
    void load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [roomId, add]);

  return { messages, error, add };
}
