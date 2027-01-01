// Every limit (D-026), one named constant each. The numbers live only here; docs/app/safety.md says what they are for.
// Shared by client (counters, disabled submit) and server (the real check). A limit that
// only the UI enforces is not a limit: API routes import from here too.

/* ── §1 Length limits (characters unless stated) ──────────────────────── */

export const DISPLAY_NAME = { min: 2, max: 40 } as const;
/** Handle: 3–30 of a-z 0-9 _ . */
export const HANDLE = { min: 3, max: 30, pattern: /^[a-z0-9_.]{3,30}$/ } as const;
export const BIO_MAX = 300;
/** Profile and group pictures: cropped square, resized on the device to this many px, then capped in bytes on the server. */
export const PICTURE_PX = 256;
export const PICTURE_MAX_BYTES = 200_000;
export const REVIEW_MAX = 5_000;

/** A highlight is a short quote, never a way to copy a book. */
export const HIGHLIGHT_MAX_CHARS = 400;
export const HIGHLIGHT_MAX_WORDS = 60;
export const HIGHLIGHTS_PER_BOOK = 50;
export const HIGHLIGHT_NOTE_MAX = 500;

export const DIARY_NOTE_MAX = 2_000;
/** Notes and daily lines one account can hold, all books together: far above real use, so a script can't fill the disk. */
export const DIARY_NOTES_MAX = 5_000;
export const DIARY_LINES_MAX = 20_000;
/** Most pages in one daily line (the table checks the same). */
export const DIARY_PAGES_MAX = 10_000;
export const SHELF_NAME_MAX = 40;
export const SHELF_DESCRIPTION_MAX = 200;
/** Books on one set of shelves: about nine boards when drawn. */
export const SHELF_BOOKS_MAX = 200;
/** Why a book is on a shelf. */
export const SHELF_NOTE_MAX = 280;
/** A shelf's cover photo: cropped to 16:9 and resized on the device, then capped in bytes on the server. */
export const SHELF_PHOTO = { w: 1200, h: 675, maxBytes: 600_000 } as const;
/** A photo of a book's cover sent with a request to add it. */
export const REQUEST_COVER = { w: 600, h: 900, maxBytes: 400_000 } as const;
/** Requests to add a book, per person a day. */
export const BOOK_REQUESTS = { max: 10, windowMs: 24 * 3_600_000 } as const;
/** A new account can't put a video on a review until it is this old and has this many books in its library (docs/app/safety.md). */
export const NEW_ACCOUNT = { days: 7, books: 3 } as const;
/** Reports from this many readers hide an item until staff decide (docs/app/safety.md). */
export const REPORTS_TO_HIDE = 3;
/** … counting only accounts at least this old. */
export const REPORTER_MIN_DAYS = 7;
export const GROUP_NAME_MAX = 60;
export const GROUP_ABOUT_MAX = 160;
export const GROUP_NAME_MIN = 3;
/** Threads a group keeps on top. */
export const GROUP_PINS = 2;
export const GROUP_SUGGESTIONS_MAX = 30;
/** One part of a book read together: "1–80", "Chapters 1 to 5". */
export const READ_PART_MAX = 60;
/** A group nobody wrote in for this long is no longer suggested; its members and links still work. */
export const GROUP_QUIET_DAYS = 60;
export const GROUP_MUTE_DAYS = 7;
export const THREAD_TITLE_MAX = 120;
export const THREAD_BODY_MAX = 5_000;
/** Books one thread or channel post can name. More than this is a shelf. */
export const THREAD_BOOKS_MAX = 5;
export const POLL_QUESTION_MAX = 120;
export const POLL_OPTION_MAX = 60;
export const COMMENT_MAX = 1_000;
/** Author post (notes, updates, excerpts). */
export const AUTHOR_POST_MAX = 10_000;
/** An excerpt of the author's own book: at most this many words. */
export const AUTHOR_EXCERPT_MAX_WORDS = 2_000;
/** A piece (D-086): a whole short work any reader posts, capped in words by its form. */
export const PIECE_MAX_WORDS = { poem: 600, story: 4_000, essay: 3_000 } as const;
export type PieceForm = keyof typeof PIECE_MAX_WORDS;
/** Characters, so the longest story still fits (Bangla words run ~6 characters with the space). */
export const PIECE_MAX_CHARS = 30_000;
/** People on a publisher's team, invitations included. */
export const TEAM_MAX = 20;
/** Parts of one story. */
export const STORY_PARTS_MAX = 200;
/** Where a piece was written ("Dhaka", "Sylhet, on the train"). */
export const PIECE_PLACE_MAX = 60;
export const STUDIO_ANNOUNCEMENT_MAX = 280;
export const LISTING_NOTE_MAX = 200;
export const LISTING_PHOTOS_MAX = 4;
export const DEAL_MESSAGE_MAX = 300;
export const REPORT_NOTE_MAX = 500;
export const PARTNER_PROOF = { min: 4, max: 500 } as const;

/* ── §2 Rate limits (per account unless stated) ───────────────────────── */

export type Rate = { max: number; windowMs: number };
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

export const RATE = {
  signupOtpPerNumber: { max: 3, windowMs: 15 * MIN },
  signupOtpPerIp: { max: 10, windowMs: 15 * MIN },
  loginPerNumber: { max: 10, windowMs: 15 * MIN },
  loginPerIp: { max: 30, windowMs: 15 * MIN },
  /** New reviews. Logging has no limit of its own: filling in the books of a lifetime is many saves. */
  reviews: { max: 30, windowMs: HOUR },
  highlights: { max: 30, windowMs: HOUR },
  commentsAndReplies: { max: 20, windowMs: 10 * MIN },
  newThreads: { max: 5, windowMs: HOUR },
  authorPosts: { max: 10, windowMs: DAY },
  /** Pieces also count as author posts. */
  authorPieces: { max: 2, windowMs: DAY },
  /** Updates a publisher posts, its whole team together. */
  publisherPosts: { max: 3, windowMs: DAY },
  teamInvites: { max: 20, windowMs: DAY },
  followsPerHour: { max: 60, windowMs: HOUR },
  followsPerDay: { max: 500, windowMs: DAY },
  followRequestsToPrivate: { max: 30, windowMs: DAY },
  /** Each kind of picture (profile, group, shelf, publisher page) counts on its own. */
  pictures: { max: 30, windowMs: HOUR },
  groupsCreated: { max: 3, windowMs: DAY },
  reports: { max: 20, windowMs: DAY },
  shelvesCreated: { max: 20, windowMs: DAY },
  /** Each start sends a CaaS OTP SMS: started tips, paid or not. */
  tipsStarted: { max: 5, windowMs: HOUR },
  tipsStartedPerDay: { max: 10, windowMs: DAY },
} as const satisfies Record<string, Rate>;

/** Author tips (D-042): the only amounts the server charges, in BDT. */
export const TIP_AMOUNTS_BDT = [2, 5, 10] as const;
/** Paid tips per account per day, in BDT: a slip of the thumb can't empty a balance. */
export const TIP_DAILY_MAX_BDT = 50;
/** Wrong CaaS codes before the tip is closed. */
export const TIP_OTP_TRIES = 5;
/** Price of one offer SMS to the reader (D-022), shown before they opt in. */
export const OFFER_SMS_PRICE_BDT = 2;

/** Marketplace caps that are counts, not windows. */
export const MARKET_ACTIVE_LISTINGS = 20;
export const MARKET_OPEN_OFFERS = 10;
export const MARKET_OPEN_OFFERS_PER_LISTING = 1;
export const MARKET_PRICE = { min: 1, max: 10_000 } as const;

/* ── Helpers (client and server) ──────────────────────────────────────── */

/** Words in Bangla or English text (whitespace-separated). */
export const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/u).length : 0);

/** Characters as a reader sees them (grapheme-ish: code points), so Bangla counts fairly. */
export const countChars = (s: string) => [...s].length;

/** True when `s` fits `max` characters (and `min`, if given) after trimming. */
export function fits(s: string, max: number, min = 0) {
  const n = countChars(s.trim());
  return n >= min && n <= max;
}

/** A highlight passage: 1–400 characters and at most 60 words. */
export function highlightTextOk(s: string) {
  return fits(s, HIGHLIGHT_MAX_CHARS, 1) && countWords(s) <= HIGHLIGHT_MAX_WORDS;
}

/** An author post body; excerpts also obey the word cap. */
export function authorPostOk(s: string, kind: "note" | "update" | "excerpt") {
  if (!fits(s, AUTHOR_POST_MAX, 1)) return false;
  return kind !== "excerpt" || countWords(s) <= AUTHOR_EXCERPT_MAX_WORDS;
}

export function pieceOk(s: string, form: PieceForm) {
  return fits(s, PIECE_MAX_CHARS, 1) && countWords(s) <= PIECE_MAX_WORDS[form];
}

/**
 * Sliding-window check over the times of earlier actions (newest last is fine).
 * Returns ms to wait (0 = allowed). Used by mock stores now, by API routes later.
 */
export function rateWait(times: number[], rate: Rate, now = Date.now()) {
  const recent = times.filter((x) => now - x < rate.windowMs).sort((a, b) => a - b);
  if (recent.length < rate.max) return 0;
  return rate.windowMs - (now - recent[recent.length - rate.max]);
}
