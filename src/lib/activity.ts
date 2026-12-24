import type { Thread } from "@/lib/groups";
import type { Book } from "@/lib/mock-data";
import type { AuthorPost, PublicShelf, ReaderSnapshot } from "@/lib/reader-data";

/** Items asked for at a time. */
export const ACTIVITY_PAGE = 20;
/** The most one request may bring (the browser asks again for as many as it already shows). */
export const ACTIVITY_MAX = 100;

/** One thing in Activity › Following; `at` is when it happened, newest first. */
export type ActivityItem = { id: string; at: number } & (
  | { kind: "log"; log: ReaderSnapshot["logs"][number] }
  | { kind: "want"; handle: string; bookId: string }
  | { kind: "highlight"; highlight: ReaderSnapshot["highlights"][number] }
  | { kind: "shelf"; shelf: PublicShelf }
  | { kind: "thread"; thread: Thread }
  | { kind: "post"; post: AuthorPost }
);

/** What a name on a card needs. */
export type Who = { handle: string; name: string; demo?: boolean };

/** A page with everything its cards show, so it is drawn once. */
export type ActivityPage = {
  items: ActivityItem[];
  people: Who[];
  books: Book[];
  /** Where the next page starts; null = that was all. */
  next: string | null;
};
