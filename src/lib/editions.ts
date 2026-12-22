// A book's editions as the reader picks "Your copy" (D-072) and "Edition you read" (D-034): the few
// facts that tell copies apart. Shared by the book page, the log sheet and /api/catalog/works/<id>/editions.

import type { Entry } from "@/lib/reader-data";
import type { Work } from "@/server/catalog/db";

export type EditionChoice = {
  id: string;
  title: string;
  publisher: string | null;
  year: number | null;
  format: string | null;
  translators: string | null;
  pages: number | null;
  cover: string | null;
};

export const FORMAT: Record<string, [string, string]> = {
  hardcover: ["Hardcover", "হার্ডকভার"],
  paperback: ["Paperback", "পেপারব্যাক"],
  ebook: ["eBook", "ই-বুক"],
  audiobook: ["Audiobook", "অডিওবুক"],
};

export function editionChoices(work: Work): EditionChoice[] {
  const translators = new Map(work.translations.flatMap((g) => g.edition_ids.map((id) => [id, g.translators] as const)));
  return work.editions.map((e) => ({
    id: e.id,
    title: e.title,
    publisher: e.publisher,
    year: e.pub_year,
    format: e.format,
    translators: translators.get(e.id) || null,
    pages: e.pages,
    cover: e.cover_url,
  }));
}

type T = (en: string, bn: string) => string;
type Num = (n: number | string) => string;

/** "Hardcover · 2019 · Anyaprokash"; the title when nothing else is known. */
export const editionLabel = (e: EditionChoice, t: T, num: Num) =>
  [e.format && FORMAT[e.format] ? t(...FORMAT[e.format]) : null, e.year ? num(e.year) : null, e.publisher].filter(Boolean).join(" · ") || e.title;

/** How many pages the reader's copy has; 0 = not known. The book's own count stands in until they pick a copy. */
export const copyPages = (e: Pick<Entry, "pages" | "editionId"> | undefined, book: { pages: number }) =>
  e?.pages ?? (e?.editionId ? 0 : book.pages);
