// A catalog work as the app's Book (the shape shelves, logs and lists use). Demo books keep
// their enrichment (ratings, moods, blurb …); any other work gets empty Boi-O data.

import { clothFor } from "@/components/catalog/catalog-cover";
import { type Book, getBook } from "@/lib/mock-data";
import type { RelatedWork, Work } from "@/server/catalog/db";

export function bookFromWork(w: Work): Book {
  const demo = getBook(w.id);
  if (demo?.enriched) return demo;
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
    authorAlt: authors.map((a) => a.alt ?? a.name).join(", "),
    year: w.first_year ?? (years.length ? Math.min(...years) : 0),
    pages,
    lang: lang === "en" ? "en" : "bn",
    genres: [],
    moods: [],
    rating: 0,
    ratings: 0,
    readingNow: 0,
    aliases: [],
    cover: clothFor(w.id),
    coverUrl: w.editions.find((e) => e.cover_url)?.cover_url ?? null,
    blurb: "",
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
    authorAlt: r.authors ?? "",
    year: 0,
    pages: 0,
    lang: "bn",
    genres: [],
    moods: [],
    rating: 0,
    ratings: 0,
    readingNow: 0,
    aliases: [],
    cover: clothFor(r.id),
    coverUrl: r.cover_url,
    blurb: "",
  };
}
