"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { UserView } from "@/lib/contracts/auth";
import { api, ClientApiError } from "./api";

type Status = "loading" | "in" | "out";

type SessionValue = {
  status: Status;
  user: UserView | null;
  /** Re-ask the server who I am (after login/register/profile change). */
  refresh: () => Promise<void>;
  setUser: (user: UserView) => void;
  logout: () => Promise<void>;
};

const SessionContext = createContext<SessionValue | null>(null);

/** Loads GET /api/auth/me once and shares the answer with the whole app. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ status: Status; user: UserView | null }>({ status: "loading", user: null });

  const refresh = useCallback(async () => {
    try {
      const { user } = await api<{ user: UserView }>("/api/auth/me");
      setState({ status: "in", user });
    } catch (err) {
      // 401 = not logged in. Any other error: treat as logged out so the user can try to log in again.
      if (!(err instanceof ClientApiError) || err.status !== 401) console.warn("session check failed", err);
      setState({ status: "out", user: null });
    }
  }, []);

  useEffect(() => {
    // Subscribe-style load: state is only set after the request answers (not synchronously in the effect).
    let alive = true;
    api<{ user: UserView }>("/api/auth/me")
      .then(({ user }) => alive && setState({ status: "in", user }))
      .catch((err) => {
        if (!(err instanceof ClientApiError) || err.status !== 401) console.warn("session check failed", err);
        if (alive) setState({ status: "out", user: null });
      });
    return () => {
      alive = false;
    };
  }, []);

  const setUser = useCallback((user: UserView) => setState({ status: "in", user }), []);

  const logout = useCallback(async () => {
    try {
      await api<void>("/api/auth/logout", { method: "POST" });
    } finally {
      setState({ status: "out", user: null });
    }
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ ...state, refresh, setUser, logout }),
    [state, refresh, setUser, logout],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used inside <SessionProvider>");
  return ctx;
}
