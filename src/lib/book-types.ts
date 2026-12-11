// Book types (catalog/RULES.md "Book types"): what readers can do with a catalog entry and where
// the app lists it. One map, read by the book page, the log/rate/shelve actions and the app API,
// so a type's rules change in one place. The catalog build sets the type (work.kind_hint):
// NULL = book, or academic · reference · report · periodical.

export type BookType = "book" | "academic" | "reference" | "report" | "periodical";

export type BookCaps = {
  /** Reading list, Reading, Read, progress and the diary (logs). */
  log: boolean;
  /** Star rating, counted in the book's average. */
  rate: boolean;
  review: boolean;
  highlight: boolean;
  /** Add to a shelf (a Letterboxd-style list). */
  shelve: boolean;
  /** Shown in Discover, genre pages, rails and "popular" lists (otherwise search, ISBN scan and the publisher page). */
  discover: boolean;
};

export const BOOK_CAPS: Record<BookType, BookCaps> = {
  book:       { log: true,  rate: true,  review: true,  highlight: true,  shelve: true, discover: true },
  // Exam guides and textbooks: students track and rate them, but they stay out of Discover.
  academic:   { log: true,  rate: true,  review: true,  highlight: true,  shelve: true, discover: false },
  // Dictionaries, encyclopedias, atlases: consulted, not read through.
  reference:  { log: false, rate: true,  review: true,  highlight: false, shelve: true, discover: false },
  // Government and NGO reports, census volumes, proceedings: no reader data except shelves.
  report:     { log: false, rate: false, review: false, highlight: false, shelve: true, discover: false },
  // Magazine issues: same as reports.
  periodical: { log: false, rate: false, review: false, highlight: false, shelve: true, discover: false },
};

const TYPES = new Set<string>(Object.keys(BOOK_CAPS));

/** The type of a work from catalog.work.kind_hint (and kind, which also marks periodicals). */
export function bookType(kindHint: string | null | undefined, kind?: string | null): BookType {
  if (kind === "periodical") return "periodical";
  return kindHint && TYPES.has(kindHint) ? (kindHint as BookType) : "book";
}

export function capsOf(type: BookType): BookCaps {
  return BOOK_CAPS[type];
}

/** A short label shown on the book page for non-book types (null for ordinary books). */
export function typeLabel(type: BookType): { en: string; bn: string } | null {
  switch (type) {
    case "academic":
      return { en: "Study guide / textbook", bn: "পাঠ্য ও সহায়ক বই" };
    case "reference":
      return { en: "Reference", bn: "রেফারেন্স" };
    case "report":
      return { en: "Report / document", bn: "প্রতিবেদন / দলিল" };
    case "periodical":
      return { en: "Magazine", bn: "পত্রিকা" };
    default:
      return null;
  }
}
