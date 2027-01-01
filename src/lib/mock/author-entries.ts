// The demo books' authors, with the demo extras of a claimed profile (lib/mock/pro.ts).

import { type Book, books, getBook } from "@/lib/mock-data";
import { type AuthorProfile, authors as proAuthors } from "@/lib/mock/pro";

const isLatin = (s: string) => /^[\x00-\x7F]*$/.test(s);

const slugify = (s: string) =>
  s
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

export type AuthorEntry = {
  id: string; // slug, used in /author/<id>
  name: string; // as printed on the book (often Bangla)
  nameAlt: string; // the other script
  bookIds: string[];
  profile?: AuthorProfile; // verified profile, when one exists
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
      });
  }
  for (const p of proAuthors) {
    const e = map.get(p.id);
    if (e) {
      e.profile = p;
      e.bookIds = [...new Set([...e.bookIds, ...p.books])];
    } else map.set(p.id, { id: p.id, name: p.name, nameAlt: p.nameAlt, bookIds: p.books, profile: p });
  }
  return [...map.values()];
}

const allAuthors: AuthorEntry[] = buildAuthors();
export const getAuthorEntry = (id: string) => allAuthors.find((a) => a.id === decodeURIComponent(id));

/** Average of the books' average ratings, weighted by number of ratings. */
export function authorRating(a: AuthorEntry): { avg: number; count: number } {
  const bs = a.bookIds.map(getBook).filter((b): b is Book => Boolean(b));
  const count = bs.reduce((n, b) => n + b.ratings, 0);
  const avg = count ? bs.reduce((s, b) => s + b.rating * b.ratings, 0) / count : 0;
  return { avg: Math.round(avg * 10) / 10, count };
}
