// The shapes the reader API sends to the browser (D-036 chunk B). The screens were built on sample
// data (src/lib/mock), so the API answers in those same shapes: Person, Log and PublicShelf.

import type { Colours } from "@/lib/publisher-page";
import type { PieceForm } from "@/lib/limits";
import type { Highlight } from "@/lib/mock/highlights";
import type { Log } from "@/lib/mock/logs";
import type { Who } from "@/lib/activity";
import type { Book } from "@/lib/mock-data";
import type { Person } from "@/lib/mock/people";
import type { PublicShelf } from "@/lib/mock/public-shelves";

export type { Highlight, Log, Person, PublicShelf };

export type FollowState = "none" | "requested" | "following";

/** What I read of a book on one day. minutes 0 = not told. */
export type Session = { id: string; date: number; pages: number; minutes: number };
export type Note = { id: string; date: number; text: string; page?: number };
/** Reading status; "dnf" = Not finished, "none" = owned/notes only. */
export type EntryStatus = "want" | "reading" | "read" | "dnf" | "none";

/** One book in my library (library.entry + its sessions and notes). Ratings are 0.5–5. */
export type Entry = {
  shelf: EntryStatus;
  page: number;
  rating?: number;
  /** Read at least once before what `shelf` says now: re-reading, or on the Reading list again (D-092). */
  readBefore?: boolean;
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

/** One reading of a book (docs/app/reading.md): under way, finished or stopped; it may carry my review.
 *  `date` is the day it ended, "" when not known or still open. */
export type MyLog = Omit<Log, "handle" | "ago"> & { created: number; startedOn?: string };

export type CustomShelf = {
  id: string;
  name: string;
  description?: string;
  isPublic: boolean;
  color: string;
  coverBookId?: string;
  bookIds: string[];
  /** How the books show by default; a visitor can switch. Absent = covers. */
  view?: ShelfView;
  numbered?: boolean;
  /** Absent = collage. */
  coverStyle?: ShelfCoverStyle;
  /** The reader's own cover photo (kept when another style is chosen). */
  photo?: string;
  /** Book id → why it is here. */
  notes?: Record<string, string>;
  hearts?: number;
  comments?: number;
  saves?: number;
  /** Reported by several readers: only the owner sees it until staff decide. */
  hidden?: boolean;
};

export const SHELF_VIEWS = ["covers", "spines", "list"] as const;
export type ShelfView = (typeof SHELF_VIEWS)[number];
export const SHELF_COVER_STYLES = ["collage", "fan", "spotlight", "gallery", "arches", "stripes", "stack", "spines", "plain", "photo"] as const;
export type ShelfCoverStyle = (typeof SHELF_COVER_STYLES)[number];

/** GET /api/shelves/[id]: a public shelf as its visitors see it. */
export type ShelfPage = {
  shelf: CustomShelf;
  owner: { handle: string; name: string; demo: boolean };
  mine: boolean;
  hearted: boolean;
};

/** What readers can heart, comment on and report besides reviews (server: reader/talk-on.ts). */
export type TalkType = "shelf" | "author_post" | "thread" | "comment" | "group";
export const REPORT_REASONS = ["spam", "harassment", "religion", "sexual", "piracy", "spoiler", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

/** Everything that is mine, loaded once after sign-in (GET /api/me/state). */
export type MyState = {
  handle: string;
  isPrivate: boolean;
  /** Whole days since I joined (new accounts: docs/app/safety.md). */
  accountDays: number;
  library: Record<string, Entry>;
  logs: MyLog[];
  follows: Record<string, FollowState>;
  requests: { handle: string; at: number }[];
  /** How many; who they are comes a page at a time (/api/readers/[handle]/people). */
  followers: number;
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
  /** Written by the author of the post it is on. */
  author?: boolean;
  /** The one comment the post's author pinned (listed first). */
  pinned?: boolean;
  replies?: ReviewComment[];
};

export type NotificationKind = "follow_request" | "follow_accepted" | "new_follower" | "heart" | "comment" | "reply" | "shelf_saved" | "highlight_heart" | "shelf_heart" | "shelf_comment" | "shelf_reply" | "author_post" | "post_comment" | "post_reply" | "thread_heart" | "thread_comment" | "thread_reply" | "group_request" | "group_approved" | "group_role" | "group_read" | "story_part" | "publisher_post" | "team_invite" | "team_role" | "page_removed";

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
  /** The author or publisher page it is about. */
  page?: { type: "person" | "publisher"; name: string; slug: string | null };
  /** The review is of a series, not a book. */
  series?: { id: string; title: string };
  created: number;
  read: boolean;
};

/**
 * The top of someone's profile (GET /api/readers/[handle]); its lists are asked for a page at a time
 * (/items, /people). `open` false = a private account I don't follow: name and handle only.
 */
export type ReaderProfile = {
  who: Who;
  open: boolean;
  bio: string;
  location: string;
  /** Favourite 10, in order. */
  featured: string[];
  /** Newest first, at most OWNED_MAX. */
  owned: string[];
  counts: { read: number; reviews: number; highlights: number; shelves: number; followers: number; following: number };
  /** People I follow who follow them: the first two, and how many in all. */
  mutuals: { names: string[]; count: number };
  books: Book[];
};
export const OWNED_MAX = 60;

export type AuthorPostKind = "note" | "excerpt" | "update" | "piece";
/** A piece by any reader, a post by the verified owner of an author page, or one by an invented demo writer (D-086). */
export type AuthorPost = {
  id: string;
  kind: AuthorPostKind;
  title?: string;
  /** In lists a piece carries its opening only; its own page has all of it. */
  body: string;
  /** Pieces only: the form, the day it was written (YYYY-MM-DD) and where. */
  form?: PieceForm;
  written?: string;
  place?: string;
  book?: { id: string; slug: string | null; title: string };
  /** A part of a story: its place, and how many there are. */
  story?: { id: string; title: string; part: number; parts: number; finished?: boolean };
  /** First on the writer's page. */
  pinned?: boolean;
  /** personId or publisherId, and slug: the catalog page it stands on. A reader who writes has neither. */
  author: { personId?: string; publisherId?: string; slug?: string; name: string; nameEn: string; handle: string; demo?: boolean; /** A publisher's own look (D-089). */ colours?: Colours; logo?: string };
  created: number;
  mine?: boolean;
  /** Hidden by reports until staff decide (only its writer still sees it). */
  hidden?: boolean;
  likes: number;
  /** Sent to the writer only. */
  dislikes?: number;
  comments: number;
  /** My own like or dislike. */
  reaction?: 1 | -1;
};
export type PostList = { posts: AuthorPost[]; more: boolean };
/** A story or essay in parts, on its own page (/stories/<id>) and in a writer's Writing. */
export type StoryCard = { id: string; title: string; form: PieceForm; parts: number; finished: boolean; updated: number };
export type Story = StoryCard & { author: AuthorPost["author"]; mine?: boolean; following?: boolean; followers: number; list: { id: string; no: number; title: string; created: number }[] };
/** What stands first on a writer's page: the pinned piece and the stories in parts. */
export type Writing = { pinned: AuthorPost | null; stories: StoryCard[] };
/** One writer's posts, filtered. `all`, `types` and `years` count everything there is to filter. */
export type PieceLibrary = PostList & { total: number; all: number; types: Record<string, number>; years: number[] };

export type PublisherRole = "admin" | "editor";
export type PublisherTeam = { role: PublisherRole; members: { id: string; handle: string; name: string; role: PublisherRole; invited?: boolean; me?: boolean }[] };

/** A page I manage in Studio; dead: an author's family or estate looks after it. */
export type MyPage = { type: "person" | "publisher"; id: string; name: string; slug: string | null; dead?: boolean; followers?: number; role?: PublisherRole };
/** GET /api/me/posts: the author and publisher pages I manage and what I posted. */
export type MyPosts = PostList & { pages: MyPage[]; stories: (StoryCard & { personId: string | null })[]; /** Pieces on my own profile. */ own: number };
/** A famous public-domain piece of the catalog, with its opening lines. */
export type ClassicPiece = { id: string; slug: string | null; title: string; form: PieceForm; year: number | null; author: string; authorEn: string | null; opening: string };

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
