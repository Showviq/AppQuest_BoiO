"use client";

// The signed-in reader's own data (GET /api/me/state), loaded once per page load and shared by the
// library, social and shelves stores. Writes go straight to the API; the stores update the screen
// first and, if the server refuses, reload this state so the screen matches the database again.
// Signed out, the stores keep what the reader chose to save in this browser (device-copy.ts).

import type { MyState } from "@/lib/reader-data";

let state: MyState | null = null;
let loading: Promise<MyState | null> | null = null;
const subs = new Set<(s: MyState) => void>();

export function loadMyState(): Promise<MyState | null> {
  loading ??= fetch("/api/me/state", { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<MyState>) : null))
    .then((s) => {
      state = s;
      if (s) subs.forEach((f) => f(s));
      return s;
    })
    .catch(() => null);
  return loading;
}

/** Called with fresh state after a refused write (and on the first load). */
export function onMyState(f: (s: MyState) => void) {
  subs.add(f);
  if (state) f(state);
  return () => void subs.delete(f);
}

export function reloadMyState() {
  loading = null;
  return loadMyState();
}

/** Forget everything (sign-out). */
export function clearMyState() {
  state = null;
  loading = null;
}

/** Send one change. On failure the server's state is reloaded, and the error text returned. */
export async function meApi(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<{ ok: boolean; data?: Record<string, unknown>; error?: string }> {
  try {
    const r = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await r.json().catch(() => ({}));
    if (r.ok) return { ok: true, data };
    void reloadMyState();
    return { ok: false, error: typeof data.error === "string" ? data.error : "Not saved." };
  } catch {
    void reloadMyState();
    return { ok: false, error: "Not saved. Check your connection." };
  }
}

/** A new id for something I create (log, shelf): the server keeps it, so a retry can't double it. */
export const newId = () => crypto.randomUUID();
