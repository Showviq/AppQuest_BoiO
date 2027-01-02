// Book types (docs/catalog/types.md "Book types", D-121): what readers can do with a catalog entry and where
// the app lists it. One map, read by the book page, the log/rate/shelve actions, readers' lists and the app API,
// so a type's rules change in one place. The catalog sets the type (work.kind_hint): NULL = book, or one of the others.

export type BookType = "book" | "scripture" | "academic" | "reference" | "report" | "periodical" | "private";

export type BookCaps = {
  /** Reading list, Reading, Read, progress and the diary (logs). */
  log: boolean;
  /**
   * Other readers see who reads it, and its page carries talk: descriptions, trivia, posts, groups, characters.
   * Off: the reading log is the reader's own, and the page keeps to facts.
   */
  shared: boolean;
  /** Star rating, counted in the book's average (only the reader's own when `shared` is off). */
  rate: boolean;
  review: boolean;
  highlight: boolean;
  /** Add to a shelf (a Letterboxd-style list). */
  shelve: boolean;
};

export const BOOK_CAPS: Record<BookType, BookCaps> = {
  book:       { log: true,  shared: true,  rate: true,  review: true,  highlight: true,  shelve: true },
  // The Quran, Vedas, Tripitaka, Bible: nobody's stars or opinions beside them, and reading them is nobody else's business.
  scripture:  { log: true,  shared: false, rate: false, review: false, highlight: false, shelve: true },
  // Textbooks, job and language tests: students track them; whether one helped is not what stars say about a book.
  academic:   { log: true,  shared: true,  rate: false, review: false, highlight: true,  shelve: true },
  // Dictionaries, encyclopedias, atlases: consulted, not read through.
  reference:  { log: false, shared: true,  rate: true,  review: true,  highlight: false, shelve: true },
  // Government and NGO reports, census volumes, proceedings: no reader data except shelves.
  report:     { log: false, shared: true,  rate: false, review: false, highlight: false, shelve: true },
  // Magazine issues: same as reports.
  periodical: { log: false, shared: true,  rate: false, review: false, highlight: false, shelve: true },
  // Stored as "controversial" (docs/catalog/types.md "Controversial and offensive"): read in private like a sacred text, with
  // stars for oneself. The app's own name for it is neutral, because the type travels to the browser.
  private:    { log: true,  shared: false, rate: true,  review: false, highlight: false, shelve: true },
};

/** The type of a work from catalog.work.kind_hint (and kind, which also marks periodicals). */
export function bookType(kindHint: string | null | undefined, kind?: string | null): BookType {
  if (kindHint === "controversial") return "private";
  if (kind === "periodical") return "periodical";
  return kindHint && Object.hasOwn(BOOK_CAPS, kindHint) ? (kindHint as BookType) : "book";
}

/** No type (a demo book, a snapshot without types) = an ordinary book. */
export function capsOf(type: BookType | undefined): BookCaps {
  return BOOK_CAPS[type ?? "book"];
}

/** Takes down every scripture page at once, should they cause trouble: the pages 404 and search leaves them out. */
export const SCRIPTURE_PAGES = true;

/** A short label shown on the book page and in lists for non-book types (null for ordinary books). */
export function typeLabel(type: BookType): { en: string; bn: string } | null {
  switch (type) {
    case "scripture":
      return { en: "Sacred text", bn: "ধর্মগ্রন্থ" };
    case "academic":
      return { en: "Study", bn: "পড়াশোনা" };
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
