"use client";

// Signed-in talk around reviews and shelves (D-039): my hearts, my saved shelves, unread notifications,
// and the counts the server returned after my last change. Filled from GET /api/me/state; writes go
// straight to the API, the screen updates first and goes back if the server refuses. Signed out (or for
// sample items with non-UUID ids) the old per-browser stores stay in charge, labelled Demo.

import { useSyncExternalStore } from "react";
import { meApi, onMyState } from "@/components/me-data";
import { UUID_RE } from "@/lib/reader-data";

type Talk = {
  /** true once my state arrived (signed in). */
  server: boolean;
  hearts: Set<string>;
  saved: Set<string>;
  unread: number;
  /** Counts the server sent back after my own change (review id / shelf id → count). */
  heartCount: Record<string, number>;
  saveCount: Record<string, number>;
  /** My own reviews' and highlights' counts (the readers snapshot leaves me out). */
  own: Record<string, { hearts: number; comments: number; off: boolean }>;
};

const NONE: Talk = { server: false, hearts: new Set(), saved: new Set(), unread: 0, heartCount: {}, saveCount: {}, own: {} };
let talk: Talk = NONE;
let wired = false;
const subs = new Set<() => void>();

function set(next: Talk) {
  talk = next;
  subs.forEach((f) => f());
}

function wire() {
  if (wired || typeof window === "undefined") return;
  wired = true;
  onMyState((s) =>
    set({
      server: true,
      // Review and highlight ids are both UUIDs, so one set holds both.
      hearts: new Set([...s.hearts, ...s.highlightHearts]),
      saved: new Set(s.savedShelves),
      unread: s.unread,
      heartCount: {},
      saveCount: {},
      own: Object.fromEntries([
        ...s.logs.map((l) => [l.id, { hearts: l.hearts ?? 0, comments: l.comments ?? 0, off: !!l.commentsOff }]),
        ...s.highlights.map((h) => [h.id, { hearts: h.hearts, comments: 0, off: false }]),
      ]),
    }),
  );
}

const subscribe = (f: () => void) => {
  wire();
  subs.add(f);
  return () => void subs.delete(f);
};

export function useTalk(): Talk {
  return useSyncExternalStore(
    subscribe,
    () => talk,
    () => NONE,
  );
}

/** Does this item live in the database (signed in and a real id), rather than in sample data? */
export const isServerItem = (id: string) => talk.server && UUID_RE.test(id);

/** Heart or unheart a review or a highlight. `base` = the count the screen shows now (before my change). */
export async function toggleHeart(id: string, base: number, kind: "log" | "highlight" = "log") {
  const on = !talk.hearts.has(id);
  const hearts = new Set(talk.hearts);
  if (on) hearts.add(id);
  else hearts.delete(id);
  set({ ...talk, hearts, heartCount: { ...talk.heartCount, [id]: Math.max(0, base + (on ? 1 : -1)) } });
  const r = kind === "log" ? await meApi("POST", "/api/me/hearts", { logId: id, on }) : await meApi("POST", "/api/me/highlight-hearts", { highlightId: id, on });
  if (r.ok && typeof r.data?.hearts === "number") set({ ...talk, heartCount: { ...talk.heartCount, [id]: r.data.hearts as number } });
  return r;
}

export async function toggleShelfSave(shelfId: string, base: number) {
  const on = !talk.saved.has(shelfId);
  const saved = new Set(talk.saved);
  if (on) saved.add(shelfId);
  else saved.delete(shelfId);
  set({ ...talk, saved, saveCount: { ...talk.saveCount, [shelfId]: Math.max(0, base + (on ? 1 : -1)) } });
  const r = await meApi("POST", "/api/me/shelf-saves", { shelfId, on });
  if (r.ok && typeof r.data?.saves === "number") set({ ...talk, saveCount: { ...talk.saveCount, [shelfId]: r.data.saves as number } });
  return r;
}

export function clearUnread() {
  if (talk.unread) set({ ...talk, unread: 0 });
}
