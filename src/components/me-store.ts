"use client";

// The signed-in reader as the browser knows them (/api/auth/me), fetched once per page load and
// shared by every component (nav, profile, comments …). undefined = still loading, null = signed out.
// After an edit, call setMe() with the user the API returned so every Avatar updates at once.

import { useEffect, useSyncExternalStore } from "react";

export type MeUser = {
  id: string;
  /** /u/<handle>. */
  handle: string;
  isPrivate: boolean;
  name: string | null;
  bio: string | null;
  /** Picture URL (versioned), or null. */
  avatar: string | null;
  phone: string;
  profileComplete: boolean;
  staff?: boolean;
};

let me: MeUser | null | undefined;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function load() {
  loading ??= fetch("/api/auth/me")
    .then((r) => r.json())
    .then((d) => {
      me = d.user ?? null;
    })
    .catch(() => {
      me = null;
    })
    .finally(emit);
  return loading;
}

/** The cached user outside React (undefined = not known yet, null = signed out). */
export const currentMe = () => me;

/** Replace the cached user (after an edit, sign-in or sign-out). */
export function setMe(user: MeUser | null) {
  me = user;
  loading = Promise.resolve();
  emit();
}

/** Fetch again (e.g. after sign-out elsewhere). */
export function refreshMe() {
  loading = null;
  return load();
}

// Signing in or out happens on the (auth) pages, where nothing here is mounted: when the last
// subscriber leaves, the next one fetches again (keeping the old value on screen meanwhile).
let stale = false;
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
    if (subs.size === 0) stale = true;
  };
};

/** The signed-in reader: undefined while loading (and on the server), null when signed out. */
export function useMe(): MeUser | null | undefined {
  const value = useSyncExternalStore(
    subscribe,
    () => me,
    () => undefined,
  );
  useEffect(() => {
    if (stale) {
      stale = false;
      loading = null;
    }
    if (me === undefined || loading === null) load();
  }, []);
  return value;
}

/** My picture URL, if I am signed in and have one. For <Avatar src=…> wherever "me" is shown. */
export const useMyAvatar = () => useMe()?.avatar ?? undefined;
