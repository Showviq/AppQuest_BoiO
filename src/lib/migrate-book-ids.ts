// One-time rewrite of demo book ids (himu, pather-panchali …) to catalog work ids in this
// browser's saved data, when books moved onto the real catalog. Idempotent: ids that are not
// old demo ids are left alone, so running it again changes nothing. Stores call it before
// reading localStorage; the first call does the work.

import { workIdFor } from "@/lib/mock/catalog-map";

const DONE = "boio-book-ids-v2";
/** Fields whose string (or string[]) value is a book id. */
const VALUE_FIELDS = new Set(["bookId", "coverBookId", "bookIds", "books", "past"]);
/** Fields holding a map keyed by book id (audio bookmarks/downloads/resume). */
const KEYED_FIELDS = new Set(["bookmarks", "downloads", "resume"]);
/** Stores whose top level is keyed by book id. */
const KEYED_ROOTS = new Set(["boio-library-v1", "boio-library-v2"]);
/** Fields holding a map whose values are book ids (club votes). */
const VALUE_MAPS = new Set(["votes"]);

const ids = (v: unknown): unknown =>
  typeof v === "string" ? workIdFor(v) : Array.isArray(v) ? v.map((x) => (typeof x === "string" ? workIdFor(x) : walk(x))) : walk(v);

const rekey = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [workIdFor(k), walk(v)]));

function walk(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(walk);
  if (!v || typeof v !== "object") return v;
  const out: Record<string, unknown> = {};
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (VALUE_FIELDS.has(k)) out[k] = ids(x);
    else if (KEYED_FIELDS.has(k) && x && typeof x === "object" && !Array.isArray(x)) out[k] = rekey(x as Record<string, unknown>);
    else if (VALUE_MAPS.has(k) && x && typeof x === "object" && !Array.isArray(x)) {
      out[k] = Object.fromEntries(Object.entries(x).map(([a, b]) => [a, typeof b === "string" ? workIdFor(b) : b]));
    }
    else out[k] = walk(x);
  }
  return out;
}

/** Rewrite one parsed store value (exported for tests). */
export function migrateStoreValue(key: string, value: unknown): unknown {
  if (KEYED_ROOTS.has(key) && value && typeof value === "object" && !Array.isArray(value)) {
    return rekey(value as Record<string, unknown>);
  }
  return walk(value);
}

/** Rewrite every boio-* store in localStorage once. Safe to call from any store's load. */
export function migrateBookIds() {
  if (typeof window === "undefined") return;
  try {
    if (localStorage.getItem(DONE)) return;
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith("boio-") || key === DONE) continue;
      const raw = localStorage.getItem(key);
      if (!raw || (raw[0] !== "{" && raw[0] !== "[")) continue;
      try {
        const next = JSON.stringify(migrateStoreValue(key, JSON.parse(raw)));
        if (next !== raw) localStorage.setItem(key, next);
      } catch {}
    }
    localStorage.setItem(DONE, "1");
  } catch {}
}
