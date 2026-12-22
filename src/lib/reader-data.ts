// The shapes the reader API sends to the browser (D-036 chunk B). The screens were built on sample
// data (src/lib/mock), so the API answers in those same shapes: Person, Log and PublicShelf.

import type { Highlight } from "@/lib/mock/highlights";
import type { Log } from "@/lib/mock/logs";
import type { Person } from "@/lib/mock/people";
import type { PublicShelf } from "@/lib/mock/public-shelves";

export type { Highlight, Log, Person, PublicShelf };

export type FollowState = "none" | "requested" | "following";

export type Session = { date: number; pages: number; minutes: number };
export type Note = { date: number; text: string; page?: number };
/** Reading status; "dnf" = Not finished, "none" = owned/notes only. */
export type EntryStatus = "want" | "reading" | "read" | "dnf" | "none";

/** One book in my library (library.entry + its sessions and notes). Ratings are 0.5–5. */
export type Entry = {
  shelf: EntryStatus;
  page: number;
  rating?: number;
  review?: string;
  favourite?: boolean;
  owned?: boolean;
  forSale?: boolean;
  notes?: Note[];
  sessions?: Session[];
  progressAt?: number;
  autoNotFinishedAt?: number;
  /** The reader's own copy (D-072): which edition, and how many pages it has (the edition's, or typed). */
  editionId?: string;
  pages?: number;
  updated: number;
};

export type MyLog = Omit<Log, "handle" | "ago"> & { created: number };

export type CustomShelf = {
  id: string;
  name: string;
  description?: string;
  isPublic: boolean;
  color: string;
  coverBookId?: string;
  bookIds: string[];
};

/** Everything that is mine, loaded once after sign-in (GET /api/me/state). */
export type MyState = {
  handle: string;
  isPrivate: boolean;
  library: Record<string, Entry>;
  logs: MyLog[];
  follows: Record<string, FollowState>;
  requests: { handle: string; at: number }[];
  followers: string[];
  shelves: CustomShelf[];
  highlights: MyHighlight[];
  /** Reviews and highlights I hearted, other readers' shelves I saved, unread notifications. */
  hearts: string[];
  highlightHearts: string[];
  savedShelves: string[];
  unread: number;
};

/** A comment on a review, as the viewer may see it (two levels). */
export type ReviewComment = {
  id: string;
  handle: string;
  name: string;
  text: string;
  created: number;
  mine?: boolean;
  replies?: ReviewComment[];
};

export type NotificationKind = "follow_request" | "follow_accepted" | "new_follower" | "heart" | "comment" | "reply" | "shelf_saved" | "highlight_heart";

/** A highlight with its heart count (mine: handle "me"). */
export type MyHighlight = Highlight & { hearts: number };
export type Notification = {
  id: string;
  kind: NotificationKind;
  handle?: string;
  name?: string;
  /** Review (heart, comment, reply) or shelf (shelf_saved) it is about. */
  objectId?: string;
  bookId?: string;
  /** The review is of a series, not a book. */
  series?: { id: string; title: string };
  created: number;
  read: boolean;
};

/**
 * Other readers' public data as this viewer may see it (GET /api/readers): privacy and blocks applied
 * on the server. The viewer is "me" in followers lists. Sized for the demo (a few hundred readers):
 * paged per-screen endpoints replace it when Activity or reviews outgrow one response (docs/08 §6).
 */
export type ReaderSnapshot = {
  people: Person[];
  /** Other readers' public highlights I may see, newest first. */
  highlights: (Highlight & { hearts: number })[];
  logs: (Log & { created: number })[];
  listAdds: { handle: string; bookId: string; ago: string; created: number }[];
  shelves: PublicShelf[];
};

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Readers who must have rated a book of a series before its average is shown (D-067). */
export const SERIES_AVERAGE_MIN = 5;
export type SeriesReview = {
  id: string;
  handle: string;
  name: string;
  mine: boolean;
  text: string;
  spoiler: boolean;
  hearts: number;
  comments: number;
  commentsOff: boolean;
  created: number;
};
/** GET /api/series/[id]/social. average: null under SERIES_AVERAGE_MIN readers. */
export type SeriesSocial = { hearts: number; hearted: boolean; average: number | null; raters: number; reviews: SeriesReview[] };
