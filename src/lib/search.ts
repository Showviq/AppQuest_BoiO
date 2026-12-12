// Multi-entity search (D-018): books, authors, publishers, shelves, readers.
// Pure functions, no React. Matches Bangla, English and Banglish spellings,
// case-insensitive, with the same folding rules as the book search.

import { type Book, books, getBook, searchBooks } from "@/lib/mock-data";
import { type Publisher, publishers } from "@/lib/mock/market";
import type { Person } from "@/lib/mock/people";
import { type AuthorProfile, authors as proAuthors } from "@/lib/mock/pro";
import type { PublicShelf } from "@/lib/mock/public-shelves";
import { bookHref, mockAuthorHref, mockPublisherHref } from "@/lib/links";

/* ── Text folding ───────────────────────────────────────────────────────── */

const norm = (s: string) =>
  s
    .normalize("NFC")
    .toLowerCase()
    .replace(/[‌‍]/g, "")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .replace(/(.)\1+/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Banglish variants collapse to one form: shonar → sanar, humaiun ≈ humayun. */
const fold = (s: string) =>
  norm(s)
    .replace(/sh/g, "s")
    .replace(/oo|ou/g, "u")
    .replace(/ee/g, "i")
    .replace(/w/g, "o")
    .replace(/z/g, "j")
    .replace(/v/g, "b")
    .replace(/ph/g, "f")
    .replace(/y/g, "i")
    .replace(/o/g, "a");

/** 3 exact · 2 prefix (of any word) · 1 contains · 0 none. */
export function matchScore(fields: (string | undefined)[], q: string): number {
  const nq = norm(q);
  const fq = fold(q);
  if (!nq) return 0;
  let best = 0;
  for (const f of fields) {
    if (!f) continue;
    const nf = norm(f);
    const ff = fold(f);
    if (nf === nq || ff === fq) return 3;
    const words = [...nf.split(" "), ...ff.split(" ")];
    if (nf.startsWith(nq) || ff.startsWith(fq) || words.some((w) => w.startsWith(nq) || w.startsWith(fq))) best = Math.max(best, 2);
    else if (nf.includes(nq) || ff.includes(fq)) best = Math.max(best, 1);
  }
  return best;
}

const isLatin = (s: string) => /^[\x00-\x7F]*$/.test(s);

export const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/* ── Authors: verified profiles + everyone who wrote a book ─────────────── */

export type AuthorEntry = {
  id: string; // slug, used in /author/<id>
  name: string; // as printed on the book (often Bangla)
  nameAlt: string; // the other script
  bookIds: string[];
  profile?: AuthorProfile; // verified profile, when one exists
  aliases: string[];
};

/** The slug for a book's author (links from book pages: mockAuthorHref(authorSlugFor(book))). */
export function authorSlugFor(book: Pick<Book, "author" | "authorAlt">): string {
  const pro = proAuthors.find((a) => [a.name, a.nameAlt].some((n) => n === book.author || n === book.authorAlt));
  if (pro) return pro.id;
  return slugify(isLatin(book.authorAlt) ? book.authorAlt : book.author);
}

function buildAuthors(): AuthorEntry[] {
  const map = new Map<string, AuthorEntry>();
  for (const b of books) {
    const id = authorSlugFor(b);
    const e = map.get(id);
    if (e) e.bookIds.push(b.id);
    else
      map.set(id, {
        id,
        name: b.author,
        nameAlt: b.authorAlt,
        bookIds: [b.id],
        aliases: b.aliases.filter((a) => fold(b.authorAlt).includes(fold(a)) || fold(b.author).includes(fold(a))),
      });
  }
  for (const p of proAuthors) {
    const e = map.get(p.id);
    if (e) {
      e.profile = p;
      e.bookIds = [...new Set([...e.bookIds, ...p.books])];
    } else map.set(p.id, { id: p.id, name: p.name, nameAlt: p.nameAlt, bookIds: p.books, profile: p, aliases: [] });
  }
  return [...map.values()];
}

export const allAuthors: AuthorEntry[] = buildAuthors();
export const getAuthorEntry = (id: string) => allAuthors.find((a) => a.id === decodeURIComponent(id));

/** Average of the books' average ratings, weighted by number of ratings. */
export function authorRating(a: AuthorEntry): { avg: number; count: number } {
  const bs = a.bookIds.map(getBook).filter((b): b is Book => Boolean(b));
  const count = bs.reduce((n, b) => n + b.ratings, 0);
  const avg = count ? bs.reduce((s, b) => s + b.rating * b.ratings, 0) / count : 0;
  return { avg: Math.round(avg * 10) / 10, count };
}

/** Authors ordered by how many readers rated their books. */
export const popularAuthors = () => [...allAuthors].sort((a, b) => authorRating(b).count - authorRating(a).count);

/* ── Search ─────────────────────────────────────────────────────────────── */

export type SearchKind = "book" | "author" | "publisher" | "shelf" | "reader";
export const searchKinds: SearchKind[] = ["book", "author", "publisher", "shelf", "reader"];

/** Plural labels for result-type chips: pick with t(l.en, l.bn). */
export const searchKindLabels: Record<SearchKind, { en: string; bn: string }> = {
  book: { en: "Books", bn: "বই" },
  author: { en: "Authors", bn: "লেখক" },
  publisher: { en: "Publishers", bn: "প্রকাশক" },
  shelf: { en: "Shelves", bn: "শেলফ" },
  reader: { en: "Readers", bn: "পাঠক" },
};

/** A shelf from either the public mock or my own (public) shelves. */
export type ShelfHit = { id: string; name: string; owner: string; bookIds: string[]; saves?: number; mine?: boolean };

export type SearchResults = {
  book: Book[];
  author: AuthorEntry[];
  publisher: Publisher[];
  shelf: ShelfHit[];
  reader: Person[];
};

export type SearchOptions = {
  myShelves?: { id: string; name: string; isPublic: boolean; bookIds: string[] }[];
  /** Other readers and their public shelves, as the viewer may see them (readers-store). */
  readers?: Person[];
  shelves?: PublicShelf[];
};

function ranked<T>(items: T[], fields: (x: T) => (string | undefined)[], q: string, tie: (x: T) => number = () => 0): T[] {
  return items
    .map((x) => ({ x, s: matchScore(fields(x), q) }))
    .filter((r) => r.s > 0)
    .sort((a, b) => b.s - a.s || tie(b.x) - tie(a.x))
    .map((r) => r.x);
}

export function shelfPool(opts: SearchOptions = {}): ShelfHit[] {
  const mine: ShelfHit[] = (opts.myShelves ?? [])
    .filter((s) => s.isPublic)
    .map((s) => ({ id: s.id, name: s.name, owner: "me", bookIds: s.bookIds, mine: true }));
  return [...(opts.shelves ?? []).map((s: PublicShelf) => ({ ...s })), ...mine];
}

export function searchAll(q: string, opts: SearchOptions = {}): SearchResults {
  if (!q.trim()) return { book: [], author: [], publisher: [], shelf: [], reader: [] };
  return {
    book: searchBooks(q),
    author: ranked(allAuthors, (a) => [a.name, a.nameAlt, ...a.aliases], q, (a) => authorRating(a).count),
    publisher: ranked(publishers, (p) => [p.name, p.nameAlt, p.id], q, (p) => p.followers),
    shelf: ranked(
      shelfPool(opts),
      (s) => {
        const owner = opts.readers?.find((p) => p.handle === s.owner);
        return [s.name, s.owner, owner?.name, "description" in s ? (s as PublicShelf).description : undefined];
      },
      q,
      (s) => s.saves ?? 0
    ),
    reader: ranked(
      opts.readers ?? [],
      (p) => [p.name, p.handle, p.location],
      q,
      (p) => p.stats.books
    ),
  };
}

export const resultCount = (r: SearchResults) => searchKinds.reduce((n, k) => n + r[k].length, 0);

/* ── Instant suggestions ───────────────────────────────────────────────── */

export type Suggestion =
  | { kind: "book"; id: string; label: string; alt: string; href: string; book: Book }
  | { kind: "author" | "publisher" | "shelf" | "reader"; id: string; label: string; alt: string; href: string };

export function shelfHref(s: ShelfHit) {
  return s.mine ? `/shelves/${s.id}` : `/shelf/${s.id}`;
}

/** Up to `max` mixed suggestions: best two of each non-book kind, then books. */
export function suggestAll(q: string, opts: SearchOptions = {}, max = 8): Suggestion[] {
  const r = searchAll(q, opts);
  const out: Suggestion[] = [];
  for (const b of r.book.slice(0, 4)) out.push({ kind: "book", id: b.id, label: b.title, alt: `${b.titleAlt} · ${b.author}`, href: bookHref(b.id), book: b });
  for (const a of r.author.slice(0, 2)) out.push({ kind: "author", id: a.id, label: a.name, alt: a.nameAlt, href: mockAuthorHref(a.id) });
  for (const p of r.publisher.slice(0, 2)) out.push({ kind: "publisher", id: p.id, label: p.name, alt: p.nameAlt, href: mockPublisherHref(p.id) });
  for (const s of r.shelf.slice(0, 2)) out.push({ kind: "shelf", id: s.id, label: s.name, alt: `@${s.owner}`, href: shelfHref(s) });
  for (const p of r.reader.slice(0, 2)) out.push({ kind: "reader", id: p.handle, label: p.name, alt: `@${p.handle}`, href: `/u/${p.handle}` });
  return out.slice(0, max);
}
