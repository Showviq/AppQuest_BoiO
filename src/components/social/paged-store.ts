"use client";

// Community's lists in the browser (GET /api/activity, /api/browse): the pages loaded so far, kept per list for
// the visit, so coming back shows a list at once, where I left it, while its first page is asked for again.
// A page brings its names and books: they are remembered before the list is drawn, so it is drawn once.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useMe } from "@/components/me-store";
import { usePostsVersion } from "@/components/social/posts-store";
import { forgetShown, rememberShown } from "@/components/social/readers-store";
import { ACTIVITY_MAX, ACTIVITY_PAGE, type ActivityItem, type ActivityPage } from "@/lib/activity";
import { rememberBooks } from "@/lib/mock-data";

type Shown = { items: ActivityItem[]; next: string | null; /** Of a book's list only. */ total?: number; ready: boolean; busy: boolean; failed: boolean; loadedAt: number };
type List = {
  shown: Shown;
  /** Whom I followed when it was loaded, and the posts version it was loaded for. */
  followed?: string;
  posts: number;
  /** Goes up when an answer on its way no longer counts. */
  turn: number;
};
const NONE: Shown = { items: [], next: null, ready: false, busy: false, failed: false, loadedAt: 0 };
/** By address without the paging, e.g. "/api/browse?kind=reviews". */
const lists = new Map<string, List>();
/** Whose lists they are; undefined = asked before the browser knew who is signed in. */
let owner: string | null | undefined;
const subs = new Set<() => void>();

const listOf = (url: string): List => {
  const l = lists.get(url) ?? { shown: NONE, posts: 0, turn: 0 };
  lists.set(url, l);
  return l;
};
const set = (l: List, next: Partial<Shown>) => {
  l.shown = { ...l.shown, ...next };
  subs.forEach((f) => f());
};

/** One page, or null; undefined when the list was asked again meanwhile. */
async function ask(url: string, l: List, query: string): Promise<ActivityPage | null | undefined> {
  const mine = ++l.turn;
  set(l, { busy: true, failed: false });
  const page = await fetch(`${url}${url.includes("?") ? "&" : "?"}${query}`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<ActivityPage>) : null))
    .catch(() => null);
  if (mine !== l.turn || lists.get(url) !== l) return undefined;
  if (!page) {
    set(l, { busy: false, failed: true });
    return null;
  }
  rememberBooks(page.books);
  rememberShown(page);
  return page;
}

/** The first `limit` items; with `keep`, what was loaded below them stays, unless there is a gap between the two. */
async function refresh(url: string, limit = ACTIVITY_PAGE, keep = true) {
  const l = listOf(url);
  const page = await ask(url, l, `limit=${limit}`);
  if (!page) return;
  const fresh = new Set(page.items.map((i) => i.id));
  const old = l.shown.items;
  const cut = old.findLastIndex((i) => fresh.has(i.id));
  const below = keep && page.next && cut >= 0 ? old.slice(cut + 1) : [];
  set(l, { items: [...page.items, ...below], next: below.length ? l.shown.next : page.next, total: page.total, ready: true, busy: false, loadedAt: Date.now() });
}

async function loadMore(url: string) {
  const l = listOf(url);
  if (l.shown.busy || !l.shown.next) return;
  const page = await ask(url, l, `limit=${ACTIVITY_PAGE}&before=${l.shown.next}`);
  if (!page) return;
  const have = new Set(l.shown.items.map((i) => i.id));
  set(l, { items: [...l.shown.items, ...page.items.filter((i) => !have.has(i.id))], next: page.next, busy: false });
}

/** After blocking someone: every list is asked again, and nothing of theirs is left in memory. */
export function forgetLists() {
  lists.clear();
  forgetShown();
  subs.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** `follows`: the readers I follow, as one string, for a list made of them; undefined until known, or when it isn't. */
export function usePaged(url: string, follows?: string) {
  const shown = useSyncExternalStore(subscribe, () => lists.get(url)?.shown ?? NONE, () => NONE);
  const me = useMe();
  const who = me === undefined ? undefined : (me?.id ?? null);
  // A post was deleted or reported, or an author followed or not any more: all that is shown is asked again.
  const posts = usePostsVersion();
  useEffect(() => {
    const l = listOf(url);
    const changed = posts !== l.posts && l.shown.ready;
    l.posts = posts;
    void refresh(url, changed ? Math.min(ACTIVITY_MAX, Math.max(ACTIVITY_PAGE, l.shown.items.length)) : ACTIVITY_PAGE, !changed);
  }, [url, posts]);
  // Someone new is followed: their older items belong between the ones already loaded.
  useEffect(() => {
    const l = listOf(url);
    if (follows === undefined || follows === l.followed) return;
    const first = l.followed === undefined;
    l.followed = follows;
    if (!first) void refresh(url, ACTIVITY_PAGE, false);
  }, [url, follows]);
  // The first request doesn't wait to know who is signed in (the server does); someone else's lists are dropped.
  useEffect(() => {
    if (who === undefined || who === owner) return;
    const other = owner !== undefined;
    owner = who;
    if (!other) return;
    lists.clear();
    forgetShown();
    void refresh(url);
  }, [url, who]);
  const more = useCallback(() => void loadMore(url), [url]);
  const retry = useCallback(() => void (listOf(url).shown.ready && listOf(url).shown.next ? loadMore(url) : refresh(url)), [url]);
  return { ...shown, more, retry };
}
