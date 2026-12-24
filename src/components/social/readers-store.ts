"use client";

// Other readers as I may see them (GET /api/readers: privacy and blocks applied by the server).
// Loaded once per page load and shared. Components call useReaders() to re-render when it arrives;
// plain helpers (getPerson, reviewsFor …) read the same data, so render code stays synchronous.
// Before it arrives every list is empty (screens show their empty or loading state).

import { useEffect, useSyncExternalStore } from "react";
import { ensureBooks } from "@/components/book-loader";
import type { ActivityPage, Who } from "@/lib/activity";
import type { Log, Person, PublicShelf, ReaderSnapshot } from "@/lib/reader-data";

const EMPTY: ReaderSnapshot = { people: [], logs: [], listAdds: [], shelves: [], highlights: [] };
let snap: ReaderSnapshot = EMPTY;
let loaded = false;
let loading: Promise<void> | null = null;
let byHandle = new Map<string, Person>();
const subs = new Set<() => void>();

function set(next: ReaderSnapshot) {
  snap = next;
  byHandle = new Map(next.people.map((p) => [p.handle, p]));
  loaded = true;
  subs.forEach((f) => f());
  // Then the books they mention that this device hasn't seen; re-render once they are in.
  const ids = [...next.logs.map((l) => l.bookId), ...next.listAdds.map((a) => a.bookId), ...next.shelves.flatMap((s) => s.bookIds), ...next.highlights.map((h) => h.bookId), ...next.people.flatMap((p) => [...p.featured, ...p.shelf, ...p.owned])];
  void ensureBooks(ids).then((added) => {
    if (added && snap === next) {
      snap = { ...next };
      subs.forEach((f) => f());
    }
  });
}

function load(fresh = false) {
  loading ??= fetch("/api/readers", { cache: fresh ? "reload" : "default" })
    .then((r) => (r.ok ? (r.json() as Promise<ReaderSnapshot>) : EMPTY))
    .then(set)
    .catch(() => set(EMPTY));
  return loading;
}

/** Fetch again after something that changes what I may see (follow, accept, block, privacy). */
export function refreshReaders() {
  loading = null;
  void load(true);
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

/** The snapshot (empty until loaded) and whether it has loaded. */
export function useReaders(): ReaderSnapshot & { ready: boolean } {
  const s = useSyncExternalStore(
    subscribe,
    () => snap,
    () => EMPTY,
  );
  useEffect(() => {
    void load();
  }, []);
  return { ...s, ready: loaded };
}

export const getPerson = (handle: string): Person | undefined => byHandle.get(decodeURIComponent(handle));

// Names, reviews and highlights that came with a page of Activity: its cards need them before (and beyond) the snapshot.
const shownPeople = new Map<string, Who>();
const shownLogs = new Map<string, ReaderSnapshot["logs"][number]>();
const shownHighlights = new Map<string, ReaderSnapshot["highlights"][number]>();
/** Someone else signed in: what the last reader could see is not theirs. */
export function forgetShown() {
  [shownPeople, shownLogs, shownHighlights].forEach((m) => m.clear());
}
export function rememberShown(page: ActivityPage) {
  for (const p of page.people) shownPeople.set(p.handle, p);
  for (const i of page.items) {
    if (i.kind === "log") shownLogs.set(i.id, i.log);
    if (i.kind === "highlight") shownHighlights.set(i.id, i.highlight);
  }
}

/** Name and Demo mark of a reader on a card. */
export const whoIs = (handle: string): Pick<Who, "name" | "demo"> | undefined => getPerson(handle) ?? shownPeople.get(handle);
export const nameOf = (handle: string) => whoIs(handle)?.name ?? handle;
export const allReaders = () => snap.people;
/** Everyone's visible logs, newest first. */
export const allLogs = (): (Log & { created: number })[] => snap.logs;
export const reviewsFor = (bookId: string) => snap.logs.filter((l) => l.bookId === bookId && l.review);
export const logsBy = (handle: string) => snap.logs.filter((l) => l.handle === handle);
export const listAdds = () => snap.listAdds;
export const publicShelves = (): PublicShelf[] => snap.shelves;
export const getPublicShelf = (id: string) => snap.shelves.find((s) => s.id === id);
export const shelvesBy = (handle: string) => snap.shelves.filter((s) => s.owner === handle);
/** Other readers' public highlights I may see (signed in: from the database). */
export const allHighlights = () => snap.highlights;
export const findHighlight = (id: string) => snap.highlights.find((h) => h.id === id) ?? shownHighlights.get(id);
export const findLog = (id: string) => snap.logs.find((l) => l.id === id) ?? shownLogs.get(id);
