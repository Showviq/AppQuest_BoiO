"use client";

// What a signed-out reader saved on this device (D-060), and moving it into a new account.
// Only a new account takes the device copy (join, profile step): an existing account already has its
// own reading, and mixing two would surprise the reader. Each item gets a fresh id (the server wants
// UUIDs); anything the server refuses (an unknown book, a limit) stays on the device.

import { meApi, newId } from "@/components/me-data";
import type { Highlight } from "@/lib/mock/highlights";
import type { CustomShelf, Entry, MyLog } from "@/lib/reader-data";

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

/** Books, logs, highlights and shelves moved, and how many stayed on the device. */
export type Moved = { moved: number; left: number };

export async function moveDeviceCopyToAccount(): Promise<Moved> {
  let moved = 0;
  let left = 0;

  const library = read<Record<string, Entry>>(DEVICE.library, {});
  const libLeft: Record<string, Entry> = {};
  for (const [bookId, e] of Object.entries(library)) {
    const path = `/api/me/library/${encodeURIComponent(bookId)}`;
    const r = await meApi("PUT", path, {
      shelf: e.shelf,
      page: e.page,
      rating: e.rating ?? null,
      favourite: !!e.favourite,
      owned: !!e.owned,
      forSale: !!e.forSale,
      progressAt: e.progressAt ?? null,
      autoNotFinishedAt: e.autoNotFinishedAt ?? null,
      editionId: e.editionId ?? null,
      pages: e.pages ?? null,
    });
    if (!r.ok) {
      libLeft[bookId] = e;
      left++;
      continue;
    }
    for (const s of e.sessions ?? []) await meApi("POST", `${path}/sessions`, s);
    for (const n of e.notes ?? []) await meApi("POST", `${path}/notes`, n);
    moved++;
  }
  keep(DEVICE.library, libLeft, !Object.keys(libLeft).length);

  const social = read<{ logs?: MyLog[] }>(DEVICE.social, {});
  const logsLeft: MyLog[] = [];
  for (const l of [...(social.logs ?? [])].reverse()) {
    const rest: Partial<MyLog> = { ...l };
    delete rest.created;
    const r = await meApi("POST", "/api/me/logs", { ...rest, id: newId() });
    if (r.ok) moved++;
    else {
      logsLeft.unshift(l);
      left++;
    }
  }
  keep(DEVICE.social, { ...social, logs: logsLeft }, !logsLeft.length);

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
