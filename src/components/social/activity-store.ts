"use client";

// Activity › Following in the browser (GET /api/activity): the pages loaded so far, kept for the visit, so
// coming back shows the list at once, where I left it, while the newest page is asked for again.
// A page brings its names and books: they are remembered before the list is drawn, so it is drawn once.

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useMe } from "@/components/me-store";
import { usePostsVersion } from "@/components/social/posts-store";
import { forgetShown, rememberShown } from "@/components/social/readers-store";
import { ACTIVITY_MAX, ACTIVITY_PAGE, type ActivityItem, type ActivityPage } from "@/lib/activity";
import { rememberBooks } from "@/lib/mock-data";

type Feed = { items: ActivityItem[]; next: string | null; ready: boolean; busy: boolean; failed: boolean };
const NONE: Feed = { items: [], next: null, ready: false, busy: false, failed: false };
let feed = NONE;
/** Whose list it is; undefined = asked before the browser knew who is signed in. */
let owner: string | null | undefined;
/** Whom I followed when the list was loaded, and the posts version it was loaded for. */
let followed: string | undefined;
let postsAt = 0;
/** Goes up when an answer on its way no longer counts. */
let turn = 0;
const subs = new Set<() => void>();
const set = (next: Partial<Feed>) => {
  feed = { ...feed, ...next };
  subs.forEach((f) => f());
};

async function ask(query: string): Promise<ActivityPage | null> {
  try {
    const r = await fetch(`/api/activity?${query}`, { cache: "no-store" });
    if (!r.ok) return null;
    const page = (await r.json()) as ActivityPage;
    rememberBooks(page.books);
    rememberShown(page);
    return page;
  } catch {
    return null;
  }
}

/** The newest `limit` items; with `keep`, what was loaded below them stays, unless there is a gap between the two. */
async function refresh(limit: number, keep = true) {
  const mine = ++turn;
  set({ busy: true, failed: false });
  const page = await ask(`limit=${limit}`);
  if (mine !== turn) return;
  if (!page) return set({ busy: false, failed: true });
  const fresh = new Set(page.items.map((i) => i.id));
  const edge = page.items.at(-1);
  const older = keep && edge && page.next && feed.items.some((i) => fresh.has(i.id)) ? feed.items.filter((i) => !fresh.has(i.id) && (i.at < edge.at || (i.at === edge.at && i.id < edge.id))) : [];
  set({ items: [...page.items, ...older], next: older.length ? feed.next : page.next, ready: true, busy: false });
}

async function more() {
  if (feed.busy || !feed.next) return;
  const mine = ++turn;
  set({ busy: true, failed: false });
  const page = await ask(`limit=${ACTIVITY_PAGE}&before=${feed.next}`);
  if (mine !== turn) return;
  if (!page) return set({ busy: false, failed: true });
  const have = new Set(feed.items.map((i) => i.id));
  set({ items: [...feed.items, ...page.items.filter((i) => !have.has(i.id))], next: page.next, busy: false });
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** `follows`: the readers I follow, as one string; undefined until known. */
export function useActivity(follows: string | undefined) {
  const now = useSyncExternalStore(subscribe, () => feed, () => NONE);
  const me = useMe();
  const who = me === undefined ? undefined : (me?.id ?? null);
  // A post was deleted or reported, or an author followed or not any more: all that is shown is asked again.
  const posts = usePostsVersion();
  useEffect(() => {
    const changed = posts !== postsAt;
    postsAt = posts;
    void refresh(changed ? Math.min(ACTIVITY_MAX, Math.max(ACTIVITY_PAGE, feed.items.length)) : ACTIVITY_PAGE, !changed);
  }, [posts]);
  // Someone new is followed: their older items belong between the ones already loaded.
  useEffect(() => {
    if (follows === undefined || follows === followed) return;
    const first = followed === undefined;
    followed = follows;
    if (!first) void refresh(ACTIVITY_PAGE, false);
  }, [follows]);
  // The first request doesn't wait to know who is signed in (the server does); someone else's list is dropped.
  useEffect(() => {
    if (who === undefined || who === owner) return;
    const other = owner !== undefined;
    owner = who;
    if (!other) return;
    feed = NONE;
    followed = undefined;
    forgetShown();
    void refresh(ACTIVITY_PAGE);
  }, [who]);
  const retry = useCallback(() => void (feed.ready && feed.next ? more() : refresh(ACTIVITY_PAGE)), []);
  return { ...now, more, retry };
}
