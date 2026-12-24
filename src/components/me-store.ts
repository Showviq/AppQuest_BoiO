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
  showInReaders: boolean;
  membership: "active" | "pending" | "blocked" | "inactive";
  charge: { amount: string; frequency: string };
};

let me: MeUser | null | undefined;
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** A failed request says nothing about being signed in: ask again, and keep what was known. */
async function ask() {
  for (const wait of [0, 700, 2500]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await fetch("/api/auth/me", { cache: "no-store" });
      if (r.ok) return ((await r.json()).user ?? null) as MeUser | null;
    } catch {}
  }
  return me ?? null;
}

function load() {
  if (loading) return loading;
  const mine: Promise<void> = ask().then((user) => {
    if (loading !== mine) return; // signed in or out, or asked again, meanwhile
    me = user;
    emit();
  });
  loading = mine;
  return mine;
}

/** The cached user outside React (undefined = not known yet, null = signed out). */
export const currentMe = () => me;

/** Replace the cached user (after an edit, sign-in or sign-out). */
export function setMe(user: MeUser | null) {
  me = user;
  loading = Promise.resolve();
  emit();
}

/** Not known any more (someone else signed in): whoever reads it next asks the server. */
export function forgetMe() {
  me = undefined;
  loading = null;
  emit();
}

/** Fetch again (e.g. after sign-out elsewhere). */
export function refreshMe() {
  loading = null;
  return load();
}

// Signing in or out happens on the (auth) pages, where nothing here is mounted: when the last
// subscriber leaves, the next one fetches again. A reader stays on screen meanwhile; "signed out" does
// not, as it is most likely what just changed.
let stale = false;
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
    if (subs.size > 0) return;
    stale = true;
    if (me === null) me = undefined;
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
