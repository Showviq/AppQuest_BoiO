// Home rails (D-018, D-027): pure helpers over the mock data. Fairs come from lib/mock/events.

import { type Book, books, getBook } from "@/lib/mock-data";
import { W } from "@/lib/mock/catalog-map";

/** Editorially picked each week (demo). */
export const BOOK_OF_THE_WEEK = W.feluda;

const isBook = (b: Book | undefined): b is Book => Boolean(b);

/** The demo books as getBook gives them: with the catalog's cover once this device has it. */
const shown = () => books.map((b) => getBook(b.id) ?? b);

/** Most-rated books, top 10. */
export const popularThisWeek = () => shown().sort((a, b) => b.ratings - a.ratings).slice(0, 10);

/** Newest first. */
export const newReleases = () => shown().sort((a, b) => b.year - a.year).slice(0, 8);

type LibraryLike = Record<string, { shelf: string; rating?: number; favourite?: boolean }>;

/**
 * "Because you liked X": books sharing genres with the reader's
 * best-rated (or favourite) books, not already in their library.
 */
export function pickedFor(library: LibraryLike): { book: Book; because?: Book }[] {
  const liked = Object.entries(library)
    .filter(([, e]) => (e.rating ?? 0) >= 4 || e.favourite)
    .sort(([, a], [, b]) => (b.rating ?? 0) - (a.rating ?? 0))
    .map(([id]) => getBook(id))
    .filter(isBook);
  const seeds = liked.slice(0, 3);
  const out: { book: Book; because?: Book }[] = [];
  const taken = new Set(Object.keys(library));
  for (const seed of seeds) {
    const near = shown()
      .filter((b) => !taken.has(b.id) && b.id !== seed.id)
      .map((b) => ({
        b,
        s: b.genres.filter((g) => seed.genres.includes(g)).length * 2,
      }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || b.b.rating - a.b.rating);
    for (const { b } of near.slice(0, 3)) {
      taken.add(b.id);
      out.push({ book: b, because: seed });
    }
  }
  // Top up with well-rated books the reader hasn't touched.
  for (const b of shown().sort((a, b) => b.rating - a.rating)) {
    if (out.length >= 8) break;
    if (taken.has(b.id)) continue;
    taken.add(b.id);
    out.push({ book: b });
  }
  return out.slice(0, 8);
}
