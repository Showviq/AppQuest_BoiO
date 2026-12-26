"use client";

import { useCallback, useEffect, useState } from "react";
import { useMe } from "@/components/me-store";

/**
 * One GET for a screen that shows other readers. Asked again when I sign in or out (the answer depends on
 * who asks), not when I follow someone: a list must not jump under the finger. `url` null = nothing to ask.
 * `missing` = the server says there is no such thing (404), which trying again won't change.
 * `arrived` sees each answer before it is drawn; give the same function every time.
 */
export function useRead<T>(url: string | null, arrived?: (data: T) => void): { data: T | null; failed: boolean; missing: boolean; retry: () => void } {
  const me = useMe();
  const who = me === undefined ? undefined : (me?.handle ?? "");
  const [got, setGot] = useState<{ url: string; data: T | null; missing: boolean } | null>(null);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!url || who === undefined) return;
    const stop = new AbortController();
    fetch(url, { cache: "no-store", signal: stop.signal })
      .then(async (r) => ({ data: r.ok ? ((await r.json()) as T) : null, missing: r.status === 404 }))
      .then(({ data, missing }) => {
        if (stop.signal.aborted) return;
        if (data) arrived?.(data);
        setGot({ url, data, missing });
      })
      .catch(() => stop.signal.aborted || setGot({ url, data: null, missing: false }));
    return () => stop.abort();
  }, [url, who, turn, arrived]);
  const mine = got?.url === url ? got : null;
  const retry = useCallback(() => {
    setGot(null);
    setTurn((n) => n + 1);
  }, []);
  return { data: mine?.data ?? null, failed: !!mine && !mine.data, missing: !!mine?.missing, retry };
}
