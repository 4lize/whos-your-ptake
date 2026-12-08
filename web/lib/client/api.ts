import type { ErrorBody } from "@/lib/contracts/common";
import { t } from "./copy";

/**
 * Tiny typed fetch wrapper for our own API (same origin, cookie session).
 * Success → parsed JSON (or undefined for 204). Failure → throws `ClientApiError`
 * carrying the server's `{ error: { code, message, details } }` (spec §6).
 */
export class ClientApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "ClientApiError";
  }
}

type Options = { method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; body?: unknown; signal?: AbortSignal };

export async function api<T>(path: string, { method = "GET", body, signal }: Options = {}): Promise<T> {
  // A picture is sent as it is (its own Content-Type); everything else is JSON.
  const raw = body instanceof Blob ? body : null;
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "Content-Type": raw ? raw.type : "application/json" },
      body: body === undefined ? undefined : (raw ?? JSON.stringify(body)),
      signal,
      cache: "no-store",
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") throw err;
    throw new ClientApiError(0, "NETWORK", t.common.networkError);
  }

  if (res.status === 204) return undefined as T;

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON body: fall through to the generic error below
  }

  if (!res.ok) {
    const e = (data as Partial<ErrorBody> | null)?.error;
    throw new ClientApiError(res.status, e?.code ?? "UNKNOWN", e?.message ?? t.common.unknownError, e?.details);
  }
  return data as T;
}

/** Message safe to show a user, for any thrown value. */
export function errorMessage(err: unknown): string {
  if (err instanceof ClientApiError) return err.message;
  return t.common.unknownError;
}

/** Field-level messages from a 400 (zod issues in `details`), keyed by field name. */
export function fieldErrors(err: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!(err instanceof ClientApiError) || !Array.isArray(err.details)) return out;
  for (const issue of err.details as { path?: unknown; message?: string }[]) {
    // Both backends send path as a joined string ("email", "items.0.name"); take its first segment.
    // An array path is accepted too. (Before: path[0] of the string "email" gave "e", so no field error showed.)
    const first = Array.isArray(issue.path) ? issue.path[0] : String(issue.path ?? "").split(".")[0];
    const key = String(first ?? "");
    if (key && issue.message && !out[key]) out[key] = issue.message;
  }
  return out;
}
