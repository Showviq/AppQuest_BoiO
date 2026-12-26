// Readers feature (D-079): what the matching API sends to the browser.
// Server: src/server/reader/match.ts. Who may be in these lists is decided there.

/** A section with fewer readers than this is not shown: one lonely match says "nobody is here". */
export const MATCH_MIN = 3;
/** Search needs this many characters. */
export const FIND_MIN = 2;
/** Reading without progress for this long is not "now": same rule as NOT_FINISHED_AFTER_DAYS in library-store.tsx. */
export const READING_IDLE_DAYS = 60;

export type ReaderCard = {
  handle: string;
  name: string;
  /** Picture URL, if they have one. */
  avatar?: string;
  demo?: boolean;
  private?: boolean;
  /** Books read; absent when their library is closed to the viewer. */
  books?: number;
  /** In search results only, under the same rule. */
  location?: string;
};
/** common: books both have read. alike: both rated enough of them, and rated them about the same. */
export type SimilarReader = ReaderCard & { common: number; alike: boolean };
export type SameBookReader = ReaderCard & { bookId: string };
/** bookIds: which of my favourites they have read. */
export type FavouritesReader = ReaderCard & { bookIds: string[] };
export type PopularReviewer = ReaderCard & { reviews: number; hearts: number };

/** GET /api/readers/match. Signed out: only popular has anyone. */
export type ReaderMatches = {
  similar: SimilarReader[];
  reading: SameBookReader[];
  favourites: FavouritesReader[];
  popular: PopularReviewer[];
};

export type BookReaderStatus = "reading" | "read";
export type BookReader = ReaderCard & { rating?: number; reviewId?: string };
export type BookReaderPage = { readers: BookReader[]; more: boolean };
/** GET /api/books/[workId]/readers: the first few of each. With ?status= a BookReaderPage. */
export type BookReaderFaces = Record<BookReaderStatus, BookReaderPage>;

/** GET /api/readers/[handle]/taste: my library beside theirs. */
export type TasteCompare = {
  both: { bookId: string; mine?: number; theirs?: number }[];
  loved: { bookId: string; rating?: number }[];
};

/** GET /api/readers/[handle]/undated: books read on a day nobody knows, a page at a time. */
export const UNDATED_PAGE = 24;
export type UndatedBook = { bookId: string; rating?: number };
export type UndatedPage = { books: UndatedBook[]; total: number; more: boolean };
