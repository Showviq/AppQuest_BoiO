// The mixed search on /search (D-018): its kinds of result, and the shelves and readers among them. Books, series,
// authors, publishers and characters come from the catalog (/api/catalog). Pure functions, no React.

import { matchScore } from "@/lib/match-text";
import type { PublicShelf } from "@/lib/reader-data";
import type { ReaderCard } from "@/lib/reader-match";

export type SearchKind = "book" | "author" | "publisher" | "shelf" | "reader";
export const searchKinds: SearchKind[] = ["book", "author", "publisher", "shelf", "reader"];

/** Someone's public shelf, or one of mine. */
export type ShelfHit = { id: string; name: string; owner: string; bookIds: string[]; saves?: number; mine?: boolean };

export type SearchOptions = {
  myShelves?: { id: string; name: string; isPublic: boolean; bookIds: string[] }[];
  /** What the server found for these words, best first (GET /api/readers/find, /api/shelves). */
  readers?: ReaderCard[];
  shelves?: PublicShelf[];
};

/** My own public shelves that match, then what the server found. */
export function searchOthers(q: string, opts: SearchOptions = {}): { shelf: ShelfHit[]; reader: ReaderCard[] } {
  if (!q.trim()) return { shelf: [], reader: [] };
  const mine = (opts.myShelves ?? [])
    .filter((x) => x.isPublic)
    .map((x) => ({ x, s: matchScore([x.name], q) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s)
    .map(({ x }) => ({ id: x.id, name: x.name, owner: "me", bookIds: x.bookIds, mine: true }));
  return { shelf: [...mine, ...(opts.shelves ?? [])], reader: opts.readers ?? [] };
}

export type Suggestion = { kind: "author" | "publisher" | "shelf" | "reader"; id: string; label: string; alt: string; href: string };

export function shelfHref(s: ShelfHit) {
  return s.mine ? `/shelves/${s.id}` : `/shelf/${s.id}`;
}

/** The best two shelves and the best two readers, for the suggestions under the box. */
export function suggestOthers(q: string, opts: SearchOptions = {}): Suggestion[] {
  const r = searchOthers(q, opts);
  return [
    ...r.shelf.slice(0, 2).map((s) => ({ kind: "shelf" as const, id: s.id, label: s.name, alt: `@${s.owner}`, href: shelfHref(s) })),
    ...r.reader.slice(0, 2).map((p) => ({ kind: "reader" as const, id: p.handle, label: p.name, alt: `@${p.handle}`, href: `/u/${p.handle}` })),
  ];
}
