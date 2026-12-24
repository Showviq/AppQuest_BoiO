"use client";

// What a signed-out reader saved on this device (D-060), and moving it into a new account.
// Only a new account takes the device copy (join, profile step): an existing account already has its
// own reading, and mixing two would surprise the reader. Each item gets a fresh id (the server wants
// UUIDs); anything the server refuses (an unknown book, a limit) stays on the device.

import { meApi, newId } from "@/components/me-data";
import type { Highlight } from "@/lib/mock/highlights";
import { type CustomShelf, type Entry, type EntryStatus, type MyLog, UUID_RE } from "@/lib/reader-data";
import { difference } from "@/lib/reading";

export const DEVICE = {
  library: "boio-device-library",
  highlights: "boio-device-highlights",
  shelves: "boio-device-shelves",
  social: "boio-device-social",
  /** "1" once the reader chose Save on this device. */
  chosen: "boio-save-on-device",
} as const;

const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const keep = (key: string, value: unknown, empty: boolean) => {
  try {
    if (empty) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

/** What this device holds, in today's shape: older copies had other statuses, lines without ids and a review per log. */
export function deviceBooks(): { library: Record<string, Entry>; logs: MyLog[] } {
  const id = <T extends object>(x: T) => {
    const has = (x as { id?: string }).id;
    return { ...x, id: has && UUID_RE.test(has) ? has : newId() };
  };
  const status = (s: string): EntryStatus =>
    s === "rereading" || s === "onhold" ? "reading" : s === "wishlist" ? "want" : s === "abandoned" ? "dnf" : s === "reading" || s === "want" || s === "read" || s === "dnf" ? s : "none";
  const library = Object.fromEntries(
    Object.entries(read<Record<string, Entry>>(DEVICE.library, {})).map(([k, e]) => [k, { ...e, shelf: status(e.shelf), sessions: e.sessions?.map(id), notes: e.notes?.map(id) }]),
  );
  const reviewed = new Set<string>();
  const logs = [...(read<{ logs?: MyLog[] }>(DEVICE.social, {}).logs ?? [])]
    .sort((a, b) => b.created - a.created)
    .map((l) => {
      const again = !!l.review && !l.earlier && reviewed.has(l.bookId);
      if (l.review) reviewed.add(l.bookId);
      return { ...id(l), ...(again ? { earlier: true } : {}) };
    });
  return { library, logs };
}

export function saveDeviceBooks({ library, logs }: { library: Record<string, Entry>; logs: MyLog[] }) {
  keep(DEVICE.library, library, !Object.keys(library).length);
  keep(DEVICE.social, { logs }, !logs.length);
}

/** Books, logs, highlights and shelves moved, and how many stayed on the device. */
export type Moved = { moved: number; left: number };

export async function moveDeviceCopyToAccount(): Promise<Moved> {
  let moved = 0;
  let left = 0;

  const mine = deviceBooks();
  const stay = { library: {} as Record<string, Entry>, logs: [] as MyLog[] };
  for (const bookId of new Set([...Object.keys(mine.library), ...mine.logs.map((l) => l.bookId)])) {
    const entry = mine.library[bookId];
    const logs = mine.logs.filter((l) => l.bookId === bookId);
    const fresh = <T extends { id: string }>(list: T[] = []) => list.map((x) => ({ ...x, id: newId() }));
    const change = difference({ logs: [] }, { entry: entry && { ...entry, sessions: fresh(entry.sessions), notes: fresh(entry.notes) }, logs: fresh(logs) });
    const r = change ? await meApi("PUT", `/api/me/library/${encodeURIComponent(bookId)}`, change) : { ok: true };
    if (r.ok) moved++;
    else {
      if (entry) stay.library[bookId] = entry;
      stay.logs.push(...logs);
      left++;
    }
  }
  saveDeviceBooks(stay);

  const highlights = read<Highlight[]>(DEVICE.highlights, []);
  const hlLeft: Highlight[] = [];
  for (const h of [...highlights].reverse()) {
    const r = await meApi("PUT", `/api/me/highlights/${newId()}`, h);
    if (r.ok) moved++;
    else {
      hlLeft.unshift(h);
      left++;
    }
  }
  keep(DEVICE.highlights, hlLeft, !hlLeft.length);

  const shelves = read<CustomShelf[]>(DEVICE.shelves, []);
  const shLeft: CustomShelf[] = [];
  for (const s of shelves) {
    const id = newId();
    const r = await meApi("PUT", `/api/me/shelves/${id}`, { ...s, id });
    if (r.ok) moved++;
    else {
      shLeft.push(s);
      left++;
    }
  }
  keep(DEVICE.shelves, shLeft, !shLeft.length);

  // Everything is in the account now: the next guest on this device starts fresh and is asked again.
  if (!left) keep(DEVICE.chosen, null, true);
  return { moved, left };
}
