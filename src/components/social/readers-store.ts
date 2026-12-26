"use client";

// What this page load has been told about other readers: names, reviews and highlights by id. Every answer
// brings the names and books its cards need; rememberShown() puts them here before the cards are drawn, so a card
// only needs an id or a handle. There is no list of "all readers": each screen asks for the page it shows
// (use-items.ts, paged-store.ts), and a name nobody sent is looked up by useWho(), many names in one request.

import { useEffect, useSyncExternalStore } from "react";
import { type ActivityPage, NAMES_MAX, type Who } from "@/lib/activity";
import type { Highlight, Log } from "@/lib/reader-data";

const people = new Map<string, Who>();
const logs = new Map<string, Log & { created: number }>();
const highlights = new Map<string, Highlight & { hearts: number }>();
let version = 0;
const subs = new Set<() => void>();
const changed = () => {
  version++;
  subs.forEach((f) => f());
};

export function rememberPeople(list: Who[]) {
  for (const p of list) people.set(p.handle, p);
  if (list.length) changed();
}
export function rememberShown(page: Pick<ActivityPage, "people" | "items">) {
  for (const i of page.items) {
    if (i.kind === "log") logs.set(i.id, i.log);
    if (i.kind === "highlight") highlights.set(i.id, i.highlight);
  }
  rememberPeople(page.people);
}
/** Someone else signed in, or I blocked someone: what could be seen before may not be mine to see. */
export function forgetShown() {
  [people, logs, highlights, asked].forEach((m) => m.clear());
  changed();
}

export const whoIs = (handle: string): Who | undefined => people.get(handle);
export const nameOf = (handle: string) => whoIs(handle)?.name ?? handle;
export const findHighlight = (id: string) => highlights.get(id);
export const findLog = (id: string) => logs.get(id);

// ── names nobody sent ──
// Thirty cards asking for thirty names in the same moment make one request, not thirty.

const asked = new Set<string>();
let waiting = new Set<string>();

function flush() {
  const list = [...waiting];
  waiting = new Set();
  for (let i = 0; i < list.length; i += NAMES_MAX) {
    const part = list.slice(i, i + NAMES_MAX);
    fetch(`/api/readers/names?h=${part.map(encodeURIComponent).join()}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ people: Who[] }>) : Promise.reject(new Error(String(r.status)))))
      .then((d) => rememberPeople(d.people))
      .catch(() => part.forEach((h) => asked.delete(h))); // the next card that needs it asks again
  }
}
function want(handle: string) {
  // The server knows me as "me"; a handle already asked for and not found has no name to wait for.
  if (!handle || handle === "me" || people.has(handle) || asked.has(handle)) return;
  asked.add(handle);
  if (!waiting.size) setTimeout(flush, 0);
  waiting.add(handle);
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};
/** Draw again when more is known. */
export const useShown = () => useSyncExternalStore(subscribe, () => version, () => 0);

/** For a list whose rows are not components of their own: looks up every name nobody has sent. */
export function useWhos(handles: string[]) {
  useShown();
  const key = handles.join();
  useEffect(() => key.split(",").forEach(want), [key]);
}

/** This reader's name and marks, looked up when no answer has brought them yet. */
export function useWho(handle: string): Who | undefined {
  const who = useSyncExternalStore(subscribe, () => people.get(handle), () => undefined);
  const missing = !who;
  useEffect(() => {
    if (missing) want(handle);
  }, [handle, missing]);
  return who;
}
