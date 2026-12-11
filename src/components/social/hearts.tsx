"use client";

// Hearts on reviews, highlights and famous pieces (poems, stories: never books): one per reader per
// item, never your own. The demo reader's hearts live on this device (localStorage); counts = seed +
// mine. Optimistic toggle. TODO(app DB): server tables, see lib/mock/hearts.ts.

import { Heart } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useNum, useT } from "@/components/i18n";
import { cn } from "@/components/ui";
import { type HeartKind, baseHearts } from "@/lib/mock/hearts";

const KEY = "boio-hearts-v1";
type Mine = Record<HeartKind, string[]>;
const EMPTY: Mine = { log: [], highlight: [], piece: [] };

let cache: Mine | null = null;
const listeners = new Set<() => void>();
function read(): Mine {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    cache = raw ? { ...EMPTY, ...(JSON.parse(raw) as Mine) } : EMPTY;
  } catch {
    cache = EMPTY;
  }
  return cache;
}
function write(next: Mine) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** My hearts (empty on the server and during hydration) and the counts they imply. */
export function useHearts() {
  const mine = useSyncExternalStore(subscribe, read, () => EMPTY);
  const has = useCallback((kind: HeartKind, id: string) => mine[kind].includes(id), [mine]);
  const count = useCallback((kind: HeartKind, id: string) => baseHearts(kind, id) + (mine[kind].includes(id) ? 1 : 0), [mine]);
  const toggle = useCallback((kind: HeartKind, id: string) => {
    const cur = read();
    const on = cur[kind].includes(id);
    write({ ...cur, [kind]: on ? cur[kind].filter((x) => x !== id) : [...cur[kind], id] });
  }, []);
  return { has, count, toggle };
}

/** Heart toggle with its count. On your own item: the count only. */
export function HeartButton({ kind, id, own = false, className = "" }: { kind: HeartKind; id: string; own?: boolean; className?: string }) {
  const t = useT();
  const num = useNum();
  const { has, count, toggle } = useHearts();
  const [bump, setBump] = useState(0);
  const on = has(kind, id);
  const n = count(kind, id);
  const label = t(`${n} hearts`, `${num(n)}টি হার্ট`);
  if (own)
    return (
      <span className={cn("inline-flex h-9 items-center gap-1 px-1 text-xs tabular-nums text-ink-soft", className)} aria-label={label} title={label}>
        <Heart size={16} aria-hidden /> {num(n)}
      </span>
    );
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? t(`Remove heart (${n})`, `হার্ট সরান (${num(n)})`) : t(`Heart (${n})`, `হার্ট দিন (${num(n)})`)}
      title={on ? t("Remove heart", "হার্ট সরান") : t("Heart", "হার্ট দিন")}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle(kind, id);
        if (!on) setBump((b) => b + 1);
      }}
      className={cn(
        "inline-flex h-9 items-center gap-1 rounded-full px-2 text-xs tabular-nums transition-colors",
        on ? "text-rose" : "text-ink-soft hover:bg-surface-2 hover:text-rose",
        className,
      )}
    >
      <Heart key={bump} size={16} fill={on ? "currentColor" : "none"} className={bump ? "pop" : undefined} aria-hidden />
      <span className={on ? "font-semibold" : undefined}>{num(n)}</span>
    </button>
  );
}
