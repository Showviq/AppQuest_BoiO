"use client";

// Comments on reviews (D-028; community.comment with target_type 'log'). Two levels, ≤ COMMENT_MAX
// characters each; the reviewer can turn them off (log.comments_off). Signed in, a review in the
// database reads and writes GET /api/reviews/[id]/comments and /api/me/comments (D-039). Sample
// reviews (signed out): seed comments for a few plus what this browser added, in localStorage.

import { guestMay } from "@/components/guest-gate";
import { useEffect, useSyncExternalStore } from "react";
import { meApi, newId } from "@/components/me-data";
import { findLog } from "@/components/social/readers-store";
import { UUID_RE } from "@/lib/reader-data";
import { isServerItem, useTalk } from "@/components/social/talk-store";
import { useToast } from "@/components/toast";
import { shortAgo } from "@/lib/dates";
import { reviewComments as SEED } from "@/lib/mock/review-comments";
import type { Comment } from "@/lib/mock/social";
import type { ReviewComment } from "@/lib/reader-data";

type Added = { c: Comment; parent?: string };
type Store = { added: Record<string, Added[]>; off: Record<string, boolean> };

const KEY = "boio-review-comments-v1";
const EMPTY: Store = { added: {}, off: {} };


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
  if (!guestMay("social")) return;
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

// ── database threads (signed in) ──────────────────────────────────────────
type Thread = { comments: Comment[]; off: boolean; loaded: boolean };
const threads = new Map<string, Thread>();
const threadSubs = new Set<() => void>();
let threadsVersion = 0;
/** The last comment on its way: deleting waits for it. */
let saving: Promise<unknown> = Promise.resolve();
const bump = () => {
  threadsVersion++;
  threadSubs.forEach((f) => f());
};
const subscribeThreads = (f: () => void) => {
  threadSubs.add(f);
  return () => void threadSubs.delete(f);
};
const shape = (c: ReviewComment): Comment => ({
  id: c.id,
  user: c.name,
  handle: c.handle,
  text: c.text,
  ago: shortAgo(c.created),
  replies: c.replies?.map(shape),
});

async function loadThread(id: string) {
  const r = await fetch(`/api/reviews/${id}/comments`, { cache: "no-store" }).catch(() => null);
  const data = r?.ok ? ((await r.json()) as { comments: ReviewComment[]; off: boolean }) : { comments: [], off: false };
  threads.set(id, { comments: data.comments.map(shape), off: data.off, loaded: true });
  bump();
}

function useServerThread(id: string, on: boolean) {
  useSyncExternalStore(subscribeThreads, () => threadsVersion, () => 0);
  useEffect(() => {
    if (on && !threads.has(id)) {
      threads.set(id, { comments: [], off: false, loaded: false });
      void loadThread(id);
    }
  }, [id, on]);
  return threads.get(id) ?? { comments: [], off: false, loaded: false };
}

/**
 * One review's thread: comments, count, whether comments are off, and actions. `always`: read it from
 * the database signed out too (series reviews have no sample data).
 */
export function useReviewThread(id: string, always = false) {
  const s = useStore();
  const talk = useTalk();
  const toast = useToast();
  const db = always || (talk.server && isServerItem(id));
  const th = useServerThread(id, db);
  if (db) {
    return {
      comments: th.comments,
      count: total(th.comments),
      off: th.off,
      setOff: (v: boolean) => {
        threads.set(id, { ...th, off: v });
        bump();
        void meApi("PATCH", `/api/me/logs/${id}`, { commentsOff: v }).then((r) => {
          if (!r.ok) {
            toast(r.error ?? "Not saved.", "error");
            void loadThread(id);
          }
        });
      },
      add: (c: Comment, parent?: string) => {
        const cid = newId();
        const mine = { ...c, id: cid, ago: "now" };
        const list = parent ? th.comments.map((x) => (x.id === parent ? { ...x, replies: [...(x.replies ?? []), mine] } : x)) : [...th.comments, mine];
        threads.set(id, { ...th, comments: list });
        bump();
        saving = meApi("POST", "/api/me/comments", { id: cid, logId: id, parentId: parent ?? null, text: c.text }).then((r) => {
          if (!r.ok) toast(r.error ?? "Not sent.", "error");
          void loadThread(id);
        });
      },
      /** Its writer, or the reviewer on their own review (the server checks). Replies go with it. */
      remove: (c: Comment) => {
        threads.set(id, { ...th, comments: th.comments.filter((x) => x.id !== c.id).map((x) => ({ ...x, replies: x.replies?.filter((r) => r.id !== c.id) })) });
        bump();
        void saving
          .then(() => meApi("DELETE", `/api/me/comments/${c.id}`))
          .then((r) => {
            if (!r.ok) toast(r.error ?? "Not saved.", "error");
            void loadThread(id);
          });
      },
    };
  }
  const comments = merge(id, s);
  return {
    comments,
    count: total(comments),
    off: Boolean(s.off[id]),
    setOff: (v: boolean) => write((x) => ({ ...x, off: { ...x.off, [id]: v } })),
    add: (c: Comment, parent?: string) => write((x) => ({ ...x, added: { ...x.added, [id]: [...(x.added[id] ?? []), { c, parent }] } })),
    remove: undefined,
  };
}

/** Comment counts for cards (no actions). */
export function useReviewCommentCount(id: string) {
  const s = useStore();
  const talk = useTalk();
  useSyncExternalStore(subscribeThreads, () => threadsVersion, () => 0);
  if (talk.server && isServerItem(id)) {
    const th = threads.get(id);
    if (th?.loaded) return { count: total(th.comments), off: th.off };
    const l = findLog(id);
    const own = talk.own[id];
    return { count: l?.comments ?? own?.comments ?? 0, off: Boolean(l?.commentsOff ?? own?.off) };
  }
  // A real review before my state is here, or signed out: its own numbers.
  const real = UUID_RE.test(id) ? findLog(id) : undefined;
  return { count: (real?.comments ?? 0) + total(merge(id, s)), off: Boolean(real?.commentsOff ?? s.off[id]) };
}
