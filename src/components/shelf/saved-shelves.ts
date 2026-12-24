"use client";

// Saved shelves are a bookmark, not a like (D-018). Signed in: social.shelf_save (the count from
// the server already includes mine). Signed out: on this device.

import { useSyncExternalStore } from "react";
import { isServerItem, toggleShelfSave, useTalk } from "@/components/social/talk-store";
import { useToast } from "@/components/toast";

const SAVED = "boio-saved-shelves";
const NONE: string[] = [];
let local: string[] | null = null;
const subs = new Set<() => void>();
const read = () => {
  if (local) return local;
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SAVED) ?? "[]");
    local = Array.isArray(v) ? v.map(String) : NONE;
  } catch {
    local = NONE;
  }
  return local;
};
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export function useSavedShelves() {
  const talk = useTalk();
  const toast = useToast();
  const mine = useSyncExternalStore(subscribe, read, () => NONE);
  const db = (id: string) => talk.server && isServerItem(id);
  const isSaved = (id: string) => (db(id) ? talk.saved.has(id) : mine.includes(id));
  const count = (id: string, base: number) => (db(id) ? (talk.saveCount[id] ?? base) : base + (mine.includes(id) ? 1 : 0));
  const toggle = (id: string, base: number) => {
    if (db(id)) {
      void toggleShelfSave(id, count(id, base)).then((r) => !r.ok && r.error && toast(r.error, "error"));
      return;
    }
    local = mine.includes(id) ? mine.filter((x) => x !== id) : [...mine, id];
    try {
      localStorage.setItem(SAVED, JSON.stringify(local));
    } catch {}
    subs.forEach((f) => f());
  };
  return { ids: talk.server ? [...talk.saved] : mine, isSaved, count, toggle };
}
