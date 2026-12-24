"use client";

// Hearts on reviews, highlights and famous pieces (poems, stories: never books): one per reader per
// item, never your own. Signed in, hearts on reviews and highlights are in the database (talk-store:
// count from the item, my hearts from my state). Sample items (pieces, and reviews and highlights
// signed out) keep this device's hearts in localStorage; counts = seed + mine. Optimistic toggle.

import { guestMay } from "@/components/guest-gate";
import { loadMyState } from "@/components/me-data";
import { currentMe } from "@/components/me-store";
import { UUID_RE } from "@/lib/reader-data";
import { Heart } from "lucide-react";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useNum, useT } from "@/components/i18n";
import { cn } from "@/components/ui";
import { type HeartKind, baseHearts } from "@/lib/mock/hearts";
import { findHighlight, findLog } from "@/components/social/readers-store";
import { isServerItem, toggleHeart, useTalk } from "@/components/social/talk-store";
import { useToast } from "@/components/toast";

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
  const talk = useTalk();
  const toast = useToast();
  const db = useCallback((kind: HeartKind, id: string) => (kind === "log" || kind === "highlight") && talk.server && isServerItem(id), [talk]);
  const has = useCallback((kind: HeartKind, id: string) => (db(kind, id) ? talk.hearts.has(id) : mine[kind].includes(id)), [mine, talk, db]);
  const count = useCallback(
    (kind: HeartKind, id: string) => {
      // A real review or highlight has its real count, signed in or not; only samples have seeded ones.
      const real = kind !== "piece" && UUID_RE.test(id) ? (talk.heartCount[id] ?? (kind === "highlight" ? findHighlight(id)?.hearts : findLog(id)?.hearts) ?? talk.own[id]?.hearts ?? 0) : null;
      return db(kind, id) ? (real ?? 0) : (real ?? baseHearts(kind, id)) + (mine[kind].includes(id) ? 1 : 0);
    },
    [mine, talk, db],
  );
  const toggle = useCallback(
    (kind: HeartKind, id: string) => {
      if (db(kind, id)) {
        void toggleHeart(id, count(kind, id), kind === "highlight" ? "highlight" : "log").then((r) => !r.ok && r.error && toast(r.error, "error"));
        return;
      }
      // Signed in, but my hearts are still on their way: one I gave before stays given.
      if (kind !== "piece" && UUID_RE.test(id) && currentMe() !== null) {
        const base = count(kind, id);
        void loadMyState().then((s) => {
          if (s && !(kind === "highlight" ? s.highlightHearts : s.hearts).includes(id)) void toggleHeart(id, base, kind).then((r) => !r.ok && r.error && toast(r.error, "error"));
        });
        return;
      }
      if (!guestMay("social")) return;
      const cur = read();
      const on = cur[kind].includes(id);
      write({ ...cur, [kind]: on ? cur[kind].filter((x) => x !== id) : [...cur[kind], id] });
    },
    [db, count, toast],
  );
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
