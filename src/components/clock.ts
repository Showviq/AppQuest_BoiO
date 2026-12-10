"use client";

// Values that depend on the clock (today, "3h ago", countdowns, greetings) differ between the
// server render and the browser, which breaks hydration. Read them through these hooks: they
// are null on the server and during hydration, and real right after (and on client navigation).

import { useEffect, useState, useSyncExternalStore } from "react";
import { dayKey } from "@/lib/dates";

const noop = () => () => {};

/** false on the server and during hydration, true after. */
export const useMounted = () =>
  useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );

/** Date.now() once mounted (null before). Ticks every `every` ms when given. */
export function useNow(every?: number): number | null {
  const mounted = useMounted();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!every) return;
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return mounted ? now : null;
}

/**
 * For sorting and grouping by age: Date.now() once mounted; before that the start of today
 * (Bangladesh time), which the server and the browser agree on.
 */
export function useStableNow(every?: number): number {
  const now = useNow(every);
  return now ?? Date.parse(`${dayKey()}T00:00:00+06:00`);
}

/** Today's "YYYY-MM-DD" in Bangladesh time once mounted (null before). */
export function useToday(): string | null {
  const now = useNow(60_000);
  return now === null ? null : dayKey(now);
}
