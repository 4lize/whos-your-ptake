"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ClientApiError } from "./api";

type State<T> = { path: string | null; data: T | null; error: ClientApiError | null };

/**
 * GET `path` and keep the answer. `path = null` means "do nothing yet".
 * `pollMs` re-asks on a timer, but only while the tab is visible (spec §6.4: save Vercel calls).
 * Old data stays on screen while re-asking, so polling never flickers.
 */
export function useResource<T>(path: string | null, pollMs?: number) {
  const [state, setState] = useState<State<T>>({ path: null, data: null, error: null });
  const loadRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!path) {
      loadRef.current = async () => {};
      return;
    }
    let alive = true;
    let inFlight = false;
    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const data = await api<T>(path);
        if (alive) setState({ path, data, error: null });
      } catch (err) {
        const error = err instanceof ClientApiError ? err : new ClientApiError(0, "UNKNOWN", String(err));
        // Keep the last good data through a network blip; drop it when the server says no.
        if (alive) setState((s) => ({ path, data: s.path === path && error.status === 0 ? s.data : null, error }));
      } finally {
        inFlight = false;
      }
    };
    loadRef.current = load;
    void load();
    if (!pollMs) return () => void (alive = false);

    const tick = () => document.visibilityState === "visible" && void load();
    const timer = window.setInterval(tick, pollMs);
    document.addEventListener("visibilitychange", tick);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [path, pollMs]);

  const reload = useCallback(() => loadRef.current(), []);
  const current = state.path === path;
  return {
    data: current ? state.data : null,
    error: current ? state.error : null,
    loading: path !== null && !current,
    reload,
  };
}
