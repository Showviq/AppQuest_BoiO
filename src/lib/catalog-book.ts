// A catalog work as the app's Book (the shape shelves, logs and lists use). Demo books keep
// their enrichment (ratings, blurb …); any other work gets empty Boi-O data.

import { clothFor } from "@/lib/cloth";
import { type BookType, bookType } from "@/lib/book-types";
import { type Book, getBook } from "@/lib/mock-data";
import { nameIn } from "@/lib/names";
import { sacredCover } from "@/lib/sacred";
import type { RelatedWork, Work, WorkHit } from "@/server/catalog/db";

/** Left out for an ordinary book: a device remembers thousands of these. */
const typeOf = (t: BookType) => (t === "book" ? {} : { type: t });

export function bookFromWork(w: Work): Book {
  const demo = getBook(w.id);
  const coverUrl = w.type === "scripture" ? sacredCover(w.id, w.title) : (w.editions.find((e) => e.cover_url)?.cover_url ?? null);
  if (demo?.enriched) return { ...demo, coverUrl: coverUrl ?? demo.coverUrl };
  const authors = w.authors.filter((a) => a.role === "author");
  const pages = Math.max(0, ...w.editions.map((e) => e.pages ?? 0));
  const lang = w.editions[0]?.lang;
  const years = w.editions.map((e) => e.pub_year).filter((y): y is number => Boolean(y));
  return {
    id: w.id,
    slug: w.slug ?? w.id,
    title: w.title,
    titleAlt: w.title_rom ?? w.title,
    author: authors.map((a) => a.name).join(", "),
    authorAlt: authors.map((a) => nameIn("en", a.name, a.alt)).join(", "),
    year: w.first_year ?? (years.length ? Math.min(...years) : 0),
    pages,
    lang: lang === "en" ? "en" : "bn",
    genres: [],
    rating: 0,
    ratings: 0,
    readingNow: 0,
    aliases: [],
    cover: clothFor(w.id),
    coverUrl,
    blurb: "",
    ...typeOf(w.type),
  };
}

/** A related work (a book inside a collection …) as a Book with what the list knows about it. */
export function bookFromRelated(r: RelatedWork): Book {
  const demo = getBook(r.id);
  if (demo) return demo;
  return {
    id: r.id,
    slug: r.slug ?? r.id,
    title: r.title,
    titleAlt: r.title,
    author: r.authors ?? "",
    authorAlt: r.authors_en ?? r.authors ?? "",
    year: 0,
    pages: 0,
    lang: "bn",
    genres: [],
    rating: 0,
    ratings: 0,
    readingNow: 0,
    aliases: [],
    cover: clothFor(r.id),
    coverUrl: r.cover_url,
    blurb: "",
  };
}

/** A search/list hit as a Book (GET /api/books fills the device's book list with these). */
export function bookFromHit(h: WorkHit): Book {
  const demo = getBook(h.work_id);
  if (demo?.enriched) return { ...demo, coverUrl: h.cover_url ?? demo.coverUrl };
  return {
    id: h.work_id,
    slug: h.slug ?? h.work_id,
    title: h.title,
    titleAlt: h.title_rom ?? h.title,
    author: h.authors ?? "",
    authorAlt: h.authors_en ?? h.authors ?? "",
    year: h.year ?? 0,
    pages: h.pages ?? 0,
    lang: h.lang === "en" ? "en" : "bn",
    genres: [],
    rating: 0,
    ratings: 0,
    readingNow: 0,
    aliases: [],
    cover: clothFor(h.work_id),
    coverUrl: h.cover_url,
    blurb: "",
    ...typeOf(bookType(h.kind_hint, h.kind)),
  };
}
