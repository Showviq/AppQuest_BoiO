"use client";

import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/me-store";

/**
 * One GET for a screen that shows other readers. Asked again when I sign in or out (the answer depends on
 * who asks), not when I follow someone: a list must not jump under the finger. `url` null = nothing to ask.
 */
export function useRead<T>(url: string | null): { data: T | null; failed: boolean; retry: () => void } {
  const me = useMe();
  const who = me === undefined ? undefined : (me?.handle ?? "");
  const [got, setGot] = useState<{ url: string; data: T | null } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!url || who === undefined) return;
    const stop = new AbortController();
    fetch(url, { cache: "no-store", signal: stop.signal })
      .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
      .then((data) => setGot({ url, data }))
      .catch(() => stop.signal.aborted || setGot({ url, data: null }));
    return () => stop.abort();
  }, [url, who, turn]);
  const mine = got?.url === url ? got : null;
  const retry = useCallback(() => {
    setGot(null);
    setTurn((n) => n + 1);
  }, []);
  return { data: mine?.data ?? null, failed: !!mine && !mine.data, retry };
}
