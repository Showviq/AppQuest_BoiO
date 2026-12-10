// Home rails (D-018): discovery first. Pure helpers over the mock data.

import { type Book, books, getBook } from "@/lib/mock-data";
import { melaStalls } from "@/lib/mock/events";
import { publishers } from "@/lib/mock/market";
import { W } from "@/lib/mock/catalog-map";

/** Seasonal: show the Boi Mela block on Home while the fair is on. */
export const MELA_LIVE = true;
export const MELA_NEW_TITLES = 312;

/** Editorially picked each week (demo). */
export const BOOK_OF_THE_WEEK = W.feluda;

const isBook = (b: Book | undefined): b is Book => Boolean(b);

/** New Mela titles with their stall, from publishers that have a stall. */
export function melaBooks(): { book: Book; stall: string }[] {
  const out: { book: Book; stall: string }[] = [];
  const seen = new Set<string>();
  for (const p of publishers) {
    const stall = melaStalls.find((s) => s.publisherId === p.id)?.stall ?? p.stall;
    for (const id of p.sections.flatMap((s) => s.bookIds)) {
      const book = getBook(id);
      if (!book || seen.has(id)) continue;
      seen.add(id);
      out.push({ book, stall });
    }
  }
  return out.slice(0, 8);
}

/** Most-rated books, top 10. */
export const popularThisWeek = () => [...books].sort((a, b) => b.ratings - a.ratings).slice(0, 10);

/** Newest first. */
export const newReleases = () => [...books].sort((a, b) => b.year - a.year).slice(0, 8);

type LibraryLike = Record<string, { shelf: string; rating?: number; favourite?: boolean }>;

/**
 * "Because you liked X": books sharing genres or moods with the reader's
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
    const near = books
      .filter((b) => !taken.has(b.id) && b.id !== seed.id)
      .map((b) => ({
        b,
        s: b.genres.filter((g) => seed.genres.includes(g)).length * 2 + b.moods.filter((m) => seed.moods.includes(m)).length,
      }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || b.b.rating - a.b.rating);
    for (const { b } of near.slice(0, 3)) {
      taken.add(b.id);
      out.push({ book: b, because: seed });
    }
  }
  // Top up with well-rated books the reader hasn't touched.
  for (const b of [...books].sort((a, b) => b.rating - a.rating)) {
    if (out.length >= 8) break;
    if (taken.has(b.id)) continue;
    taken.add(b.id);
    out.push({ book: b });
  }
  return out.slice(0, 8);
}
