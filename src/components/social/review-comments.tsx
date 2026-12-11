"use client";

// Comments on reviews (D-028; community.comment with target_type 'log'). Two levels, ≤ COMMENT_MAX
// characters each; the reviewer can turn them off (log.comments_off). Demo: seed comments for a few
// reviews plus what this browser added, in localStorage.

import { useSyncExternalStore } from "react";
import type { Comment } from "@/lib/mock/social";

type Added = { c: Comment; parent?: string };
type Store = { added: Record<string, Added[]>; off: Record<string, boolean> };

const KEY = "boio-review-comments-v1";
const EMPTY: Store = { added: {}, off: {} };

/** Seeded demo threads (review id → comments). */
const SEED: Record<string, Comment[]> = {
  l1: [
    { id: "rc1", user: "Tanvir", handle: "tanvir", text: "দুর্গার অংশটা আমিও ভুলতে পারি না।", ago: "1h", replies: [
      { id: "rc1r1", user: "Nusrat", handle: "nusrat.reads", text: "কাশবনের দৃশ্যটা!", ago: "45m" },
    ] },
    { id: "rc2", user: "Ayesha", handle: "ayesha_k", text: "Film or book first?", ago: "30m" },
  ],
  l4: [{ id: "rc3", user: "Imran", handle: "imran.h", text: "Animal Farm next?", ago: "20h" }],
  r2: [
    { id: "rc4", user: "Nusrat", handle: "nusrat.reads", text: "A mood! ঠিক বলেছ।", ago: "2mo" },
    { id: "rc5", user: "Sadia", handle: "sadia.islam", text: "মিসির আলি না হিমু? চিরকালের প্রশ্ন।", ago: "2mo", replies: [
      { id: "rc5r1", user: "Rafi", handle: "rafi.bd", text: "হিমু, সবসময়।", ago: "2mo" },
    ] },
  ],
  "c-himu-1": [{ id: "rc6", user: "Anika", handle: "anika.r", text: "হলুদ পাঞ্জাবি কিনে ফেলো 😄", ago: "6d" }],
};

let cache: Store | null = null;
const listeners = new Set<() => void>();

function read(): Store {
  if (cache) return cache;
  try {
    cache = { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    cache = EMPTY;
  }
  return cache!;
}

function write(fn: (s: Store) => Store) {
  cache = fn(read());
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {}
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

function useStore() {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Seeded thread plus this browser's additions, two levels. */
function merge(id: string, s: Store): Comment[] {
  const list: Comment[] = (SEED[id] ?? []).map((c) => ({ ...c, replies: [...(c.replies ?? [])] }));
  for (const { c, parent } of s.added[id] ?? []) {
    const p = parent ? list.find((x) => x.id === parent) : undefined;
    if (p) p.replies = [...(p.replies ?? []), c];
    else list.push(c);
  }
  return list;
}

const total = (list: Comment[]) => list.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);

/** One review's thread: comments, count, whether comments are off, and actions. */
export function useReviewThread(id: string) {
  const s = useStore();
  const comments = merge(id, s);
  return {
    comments,
    count: total(comments),
    off: Boolean(s.off[id]),
    setOff: (v: boolean) => write((x) => ({ ...x, off: { ...x.off, [id]: v } })),
    add: (c: Comment, parent?: string) => write((x) => ({ ...x, added: { ...x.added, [id]: [...(x.added[id] ?? []), { c, parent }] } })),
  };
}

/** Comment counts for cards (no actions). */
export function useReviewCommentCount(id: string) {
  const s = useStore();
  return { count: total(merge(id, s)), off: Boolean(s.off[id]) };
}
