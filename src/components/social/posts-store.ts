"use client";

// Author posts in the browser: lists by query (/api/posts), and the catalog authors I follow
// (/api/me/author-follows), shared by every follow button. Signed out, nobody is followed.

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { meApi } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import type { AuthorPost, PostList } from "@/lib/reader-data";

// ── lists ────────────────────────────────────────────────────────────────

let version = 0;
const listeners = new Set<() => void>();
/** After I post, edit or delete, or follow someone: every list on screen fetches again. */
export function postsChanged() {
  version++;
  listeners.forEach((f) => f());
}
const onLists = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Goes up with every postsChanged(). */
export const usePostsVersion = () => useSyncExternalStore(onLists, () => version, () => 0);

const EMPTY: AuthorPost[] = [];

/**
 * The posts of one query ("kind=piece&form=poem"), newest first; null = nothing to ask. `initial` is
 * what the server already rendered for this query, so it is not fetched again.
 */
export function usePosts(query: string | null, initial?: PostList) {
  const me = useMe();
  const v = usePostsVersion();
  const key = query === null || me === undefined ? null : `${query}|${me?.id ?? ""}|${v}`;
  const [got, setGot] = useState<{ key: string | null; query: string | null } & PostList>({ key: null, query, posts: initial?.posts ?? EMPTY, more: initial?.more ?? false });
  const [busy, setBusy] = useState(false);
  const rendered = useRef(initial ? { query, v } : null);

  useEffect(() => {
    if (key === null || query === null) return;
    if (rendered.current?.query === query && rendered.current.v === v) return;
    let live = true;
    void fetchPosts(query).then((r) => live && setGot({ key, query, ...r }));
    return () => {
      live = false;
    };
  }, [key, query, v]);

  const last = got.posts.at(-1)?.created;
  const loadMore = useCallback(async () => {
    if (query === null || !last) return;
    setBusy(true);
    const r = await fetchPosts(`${query}&before=${last}`);
    setBusy(false);
    setGot((g) => (g.query === query ? { ...g, posts: [...g.posts, ...r.posts.filter((p) => !g.posts.some((x) => x.id === p.id))], more: r.more } : g));
  }, [query, last]);

  const mine = got.query === query;
  return { posts: mine ? got.posts : EMPTY, more: mine && got.more, ready: query === null || (mine && (got.key !== null || !!initial)), busy, loadMore };
}

const fetchPosts = (query: string): Promise<PostList> =>
  fetch(`/api/posts?${query}`, { cache: "no-store" })
    .then((r) => (r.ok ? (r.json() as Promise<PostList>) : { posts: [], more: false }))
    .catch(() => ({ posts: [], more: false }));

// ── authors and publishers I follow ─────────────────────────────────────────────────────

const NONE: ReadonlySet<string> = new Set();
let follows: ReadonlySet<string> = NONE;
let owner: string | null = null;
const subs = new Set<() => void>();
const set = (next: ReadonlySet<string>) => {
  follows = next;
  subs.forEach((f) => f());
};

async function load(userId: string) {
  owner = userId;
  const r = await fetch("/api/me/author-follows", { cache: "no-store" }).catch(() => null);
  const ids = r?.ok ? ((await r.json()) as { authors: string[]; publishers: string[] }) : null;
  if (owner !== userId) return;
  if (ids) set(new Set([...ids.authors, ...ids.publishers]));
  else owner = null;
}

export function useAuthorFollows() {
  const me = useMe();
  const ids = useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    () => follows,
    () => NONE,
  );
  useEffect(() => {
    if (me && owner !== me.id) void load(me.id);
    if (me === null && owner) {
      owner = null;
      set(NONE);
    }
  }, [me]);
  return ids;
}

/** Follow or unfollow; undone if the server refuses. Resolves to the error, if any. */
export async function setAuthorFollow(personId: string, on: boolean, publisher = false): Promise<string | undefined> {
  const change = (add: boolean) => {
    const next = new Set(follows);
    if (add) next.add(personId);
    else next.delete(personId);
    set(next);
  };
  change(on);
  const r = await meApi("POST", "/api/me/author-follows", publisher ? { publisherId: personId, on } : { personId, on });
  if (!r.ok) {
    change(!on);
    return r.error ?? "Not saved.";
  }
  postsChanged();
}
