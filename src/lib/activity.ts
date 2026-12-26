import type { Thread } from "@/lib/groups";
import type { Book } from "@/lib/mock-data";
import type { AuthorPost, Highlight, Log, PublicShelf } from "@/lib/reader-data";

/** Items asked for at a time. */
export const ACTIVITY_PAGE = 20;
/** The most one request may bring (the browser asks again for as many as it already shows). */
export const ACTIVITY_MAX = 100;

/** One thing in Activity › Following; `at` is when it happened, newest first. */
export type ActivityItem = { id: string; at: number } & (
  | { kind: "log"; log: Log & { created: number } }
  | { kind: "want"; handle: string; bookId: string }
  | { kind: "highlight"; highlight: Highlight & { hearts: number } }
  | { kind: "shelf"; shelf: PublicShelf }
  | { kind: "thread"; thread: Thread }
  | { kind: "post"; post: AuthorPost }
);

/** What a name on a card, and its Follow button, need. The counts are absent when the viewer may not see that reader's books. */
export type Who = { handle: string; name: string; demo?: boolean; private?: boolean; reviews?: number; followers?: number };

/** A page with everything its cards show, so it is drawn once. */
export type ActivityPage = {
  items: ActivityItem[];
  people: Who[];
  books: Book[];
  /** Where the next page starts; null = that was all. */
  next: string | null;
  /** One book's first page: how many there are by others than me, counted up to COUNT_MAX. */
  total?: number;
};
/** Nobody reads a list this long to its end: "1000+" says enough, and counting further costs more the more there is. */
export const COUNT_MAX = 1000;

/** The two public lists of Community, Reviews and Highlights: whose, in which order, of which book. */
export type Browse = { kind: "reviews" | "highlights"; who: "everyone" | "following"; sort: "popular" | "recent"; book: string | null; /** Any of these books (an author's page). */ books: string[] | null; video: boolean };
/** Names asked for in one request (GET /api/readers/names). */
export const NAMES_MAX = 100;
/** The lists on a profile (GET /api/readers/[handle]/items). */
export const PROFILE_LISTS = ["diary", "reviews", "highlights", "shelves"] as const;
export type ProfileList = (typeof PROFILE_LISTS)[number];
/** What everyone likes lately (GET /api/popular?kinds=): Home's and Discover's rails. */
export const POPULAR_KINDS = ["reviews", "highlights", "shelves"] as const;
export type PopularKind = (typeof POPULAR_KINDS)[number];
/** GET /api/readers/[handle]/people: a page of followers, or of whom they follow. */
export type PeoplePage = { people: Who[]; next: string | null };

/** Books with items in such a list, most first (the book filter). */
export type BrowseBooks = { counts: [bookId: string, n: number][]; books: Book[] };
