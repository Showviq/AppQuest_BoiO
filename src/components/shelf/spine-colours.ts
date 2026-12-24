"use client";

// Spine colours for the books on screen (GET /api/cover-colours), asked for in one batch per frame and
// kept for the visit. Until they arrive a spine uses the book's cloth colours.

import { useEffect, useSyncExternalStore } from "react";
import type { SpineColours } from "@/lib/cover-palette";
import { isStoredCover } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";

const known = new Map<string, SpineColours>();
const asked = new Set<string>();
let waiting: string[] = [];
let version = 0;
const subs = new Set<() => void>();
const PER_REQUEST = 100;

export async function loadColours(books: Book[]) {
  const keys = books.flatMap((b) => (b.coverUrl && isStoredCover(b.coverUrl) && !known.has(b.coverUrl) ? [b.coverUrl] : []));
  const before = known.size;
  for (let i = 0; i < keys.length; i += PER_REQUEST) {
    try {
      const r = await fetch(`/api/cover-colours?keys=${keys.slice(i, i + PER_REQUEST).join(",")}`);
      if (r.ok) for (const [k, c] of Object.entries(((await r.json()) as { colours: Record<string, SpineColours> }).colours)) known.set(k, c);
    } catch {}
  }
  // Only for news: a redraw may ask again (the picture to share does).
  if (known.size === before) return;
  version++;
  subs.forEach((f) => f());
}

function want(books: Book[]) {
  const fresh = books.filter((b) => b.coverUrl && isStoredCover(b.coverUrl) && !asked.has(b.coverUrl));
  if (!fresh.length) return;
  fresh.forEach((b) => asked.add(b.coverUrl!));
  if (!waiting.length)
    setTimeout(() => {
      const keys = waiting;
      waiting = [];
      void loadColours(keys.map((coverUrl) => ({ coverUrl }) as Book));
    }, 16);
  waiting.push(...fresh.map((b) => b.coverUrl!));
}

export const coloursOf = (b: Book) => (b.coverUrl ? known.get(b.coverUrl) : undefined);

/** Ask for these books' colours; re-renders when they arrive. `on: false` = not needed (yet). */
export function useColours(books: Book[], on = true) {
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => version,
    () => 0,
  );
  const keys = on ? books.map((b) => b.coverUrl ?? "").join() : "";
  useEffect(() => {
    if (keys) want(books);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- by cover, not by array
  }, [keys]);
  return coloursOf;
}
