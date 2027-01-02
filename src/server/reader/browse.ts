import "server-only";
import { type RawBuilder, sql } from "kysely";
import { type ActivityPage, type Browse, type BrowseBooks, COUNT_MAX } from "@/lib/activity";
import { capsOf } from "@/lib/book-types";
import { bookFromHit } from "@/lib/catalog-book";
import { UUID_RE } from "@/lib/reader-data";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { db } from "@/server/db";
import { cardsOf } from "./feed";
import { notBlocked } from "./groups";
import { isForAll } from "./kept-private";
import { type Placed, isMicros, micros, moment, ms, pageSize } from "./paging";

/**
 * Community › Reviews and Highlights (D-094): every reader's public reviews or highlights, a page at a time.
 * Popular = most hearts, those of the last 30 days counting four times. My own reviews are left out, as in
 * Activity; my highlights are in (they carry their own menu).
 *
 * Each list is read in order from an index of 0026_reader_lists.sql, so a page costs the same however many there
 * are. `npm run scale` fails when a change here makes one read the whole table again.
 */

const BOOST = 4;
const BOOST_DAYS = 30;
const DAY = 86_400_000;
/** Books in one ?books= list. */
const BOOKS_ASKED = 60;

/** Filters from the query string; anything unknown is the default. */
export function browseOf(q: URLSearchParams): Browse {
  const who = q.get("who") === "following" ? "following" : "everyone";
  const sort = q.get("sort");
  const books = q.get("books");
  return {
    kind: q.get("kind") === "highlights" ? "highlights" : "reviews",
    who,
    sort: sort === "popular" || sort === "recent" ? sort : who === "everyone" ? "popular" : "recent",
    book: q.get("book"),
    books: books === null ? null : [...new Set(books.split(","))].slice(0, BOOKS_ASKED),
    video: q.get("video") === "1",
  };
}

type Kind = Browse["kind"];
// The names both tables share (user_id, work_id, heart_count, created_at) let one set of queries serve both.
// The conditions are written exactly as in the partial indexes, or PostgreSQL can't use them.
const TABLE: Record<Kind, RawBuilder<unknown>> = { reviews: sql`library.log`, highlights: sql`library.highlight` };
const SHOWN: Record<Kind, RawBuilder<unknown>> = {
  reviews: sql`x.review IS NOT NULL AND x.deleted_at IS NULL AND x.hidden_at IS NULL`,
  highlights: sql`x.visibility = 'public' AND x.deleted_at IS NULL AND x.hidden_at IS NULL`,
};
/** Its owner has an account, and shows it to this viewer (privacy and blocks). */
const mayRead = (viewer: string | null) => sql`
  EXISTS (SELECT 1 FROM identity.app_user u WHERE u.id = x.user_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL) AND social.can_view(${viewer}::uuid, x.user_id)`;
/** The people I follow, as a CTE. */
const followed = (viewer: string | null) => sql`
  who AS MATERIALIZED (
    SELECT u.id FROM social.follow f JOIN identity.app_user u ON u.id = f.followee_id
    WHERE f.follower_id = ${viewer}::uuid AND f.status = 'accepted' AND u.deleted_at IS NULL AND u.handle IS NOT NULL AND ${notBlocked(viewer, sql`u.id`)})`;

/**
 * Everything a list may hold: which rows, before order and page. `quiet`: no spoilers. What everyone is shown unasked has no
 * book kept out of Discover (D-135); its own page, and the people who follow the reader, do have them.
 */
function wanted(viewer: string | null, b: Browse, quiet = false) {
  return sql`${SHOWN[b.kind]}
    ${b.kind === "reviews" ? sql`AND x.user_id IS DISTINCT FROM ${viewer}::uuid` : sql``}
    ${b.kind === "reviews" && b.video ? sql`AND x.video_id IS NOT NULL` : sql``}
    ${b.who === "everyone" && !b.book && !b.books ? sql`AND ${isForAll(sql`x.work_id`)}` : sql``}
    ${quiet ? sql`AND NOT x.has_spoiler` : sql``}`;
}

/** "<score>_<µs>_<id>_<ms the first page was asked>": ages are counted from the same moment on every page, or items would change places between two. */
type From = { score: number; at: RawBuilder<unknown>; id: string; now: number };
function cursorOf(x: string | null): From | null {
  const [score, us, id, asked] = (x ?? "").split("_");
  const [s, now] = [score, asked].map((v) => (v && /^\d{1,13}$/.test(v) ? Number(v) : NaN));
  return id && UUID_RE.test(id) && isMicros(us) && s < 2e9 && now < 4e12 ? { score: s, at: moment(us), id, now } : null;
}
const cursorFor = (r: Scored, now: number) => `${r.score}_${r.us}_${r.id}_${now}`;
type Scored = Placed & { score: number };

/** Rows after the cursor among those whose hearts count `times`, said with bare columns so the index can start there. */
function after(from: From | null, times: number): RawBuilder<unknown> {
  if (!from) return sql`true`;
  const hearts = Math.floor(from.score / times);
  return from.score % times === 0
    ? sql`(x.heart_count, x.created_at, x.id) < (${hearts}::int, ${from.at}, ${from.id}::uuid)`
    : sql`x.heart_count <= ${hearts}::int`;
}

const COLUMNS = sql`x.id, x.created_at AS at, x.heart_count AS hearts`;
const BY_HEARTS = sql`ORDER BY x.heart_count DESC, x.created_at DESC, x.id DESC`;
const BY_DATE = sql`ORDER BY x.created_at DESC, x.id DESC`;

/** The Mondays (UTC, as date_trunc('week') has them) of the weeks between two moments. */
function weeksSince(start: number, end: number): string[] {
  const out: string[] = [];
  const first = Math.floor(start / DAY);
  // Day 0 (1970-01-01) was a Thursday, so Mondays are the days with (day + 3) % 7 = 0.
  for (let day = first - ((first + 3) % 7); day * DAY <= end; day += 7) out.push(new Date(day * DAY).toISOString().slice(0, 10));
  return out;
}

/** Candidates for the page: at most a few times `take` rows, sure to hold the right ones. */
function candidates(viewer: string | null, b: Browse, from: From | null, now: number, take: number, quiet: boolean): RawBuilder<unknown> {
  const T = TABLE[b.kind];
  const keep = wanted(viewer, b, quiet);
  const fresh = sql`${new Date(now - BOOST_DAYS * DAY)}::timestamptz`;
  const popular = b.sort === "popular";
  const books = b.books ?? (b.book ? [b.book] : null);
  const inOrder = popular ? BY_HEARTS : BY_DATE;
  const later = from ? sql`(x.created_at, x.id) < (${from.at}, ${from.id}::uuid)` : sql`true`;
  /** Popular, among rows found by `where`: the fresh ones and the older ones each in their own order of hearts. */
  const both = (where: RawBuilder<unknown>) => sql`
    (SELECT ${COLUMNS} FROM ${T} x WHERE ${where} AND ${keep} AND ${mayRead(viewer)} AND x.created_at >= ${fresh} AND ${after(from, BOOST)} ${BY_HEARTS} LIMIT ${take})
    UNION ALL
    (SELECT ${COLUMNS} FROM ${T} x WHERE ${where} AND ${keep} AND ${mayRead(viewer)} AND x.created_at < ${fresh} AND ${after(from, 1)} ${BY_HEARTS} LIMIT ${take})`;

  if (b.who === "following") {
    // Per person I follow, from their own rows.
    const mine = sql`x.user_id = w.id ${books ? sql`AND x.work_id = ANY(${books}::uuid[])` : sql``}`;
    return sql`SELECT y.* FROM who w CROSS JOIN LATERAL (${popular ? both(mine) : sql`SELECT ${COLUMNS} FROM ${T} x WHERE ${mine} AND ${keep} AND ${later} ${inOrder} LIMIT ${take}`}) y`;
  }
  if (books) {
    // Written out book by book, for the same reason as the weeks below: a famous book has ten thousand times the reviews of most.
    const its = books.map((id) => sql`x.work_id = ${id}::uuid`);
    return sql.join(its.map((where) => (popular ? both(where) : sql`(SELECT ${COLUMNS} FROM ${T} x WHERE ${where} AND ${keep} AND ${mayRead(viewer)} AND ${later} ${inOrder} LIMIT ${take})`)), sql` UNION ALL `);
  }
  if (!popular) return sql`SELECT ${COLUMNS} FROM ${T} x WHERE ${keep} AND ${mayRead(viewer)} AND ${later} ${inOrder} LIMIT ${take}`;
  // Everyone's, by popularity. Fresh items: the best of each calendar week they fall in. Older ones: down the list of
  // all items by hearts. A fresh item met there outranks everything below it, so it is on this page already or was on
  // an earlier one: skipping those costs at most what has been scrolled past.
  // The weeks are written out one by one: PostgreSQL knows how many items a named week has, and only then trusts the
  // index to be the quick way. Joined to a list of weeks it guesses low, and sorts whole weeks instead.
  const week = (monday: string) => sql`
    (SELECT ${COLUMNS} FROM ${T} x
     WHERE date_trunc('week', x.created_at AT TIME ZONE 'UTC') = ${monday}::timestamp AND ${keep} AND ${mayRead(viewer)} AND x.created_at >= ${fresh} AND ${after(from, BOOST)}
     ${BY_HEARTS} LIMIT ${take})`;
  return sql`
    ${sql.join(weeksSince(now - BOOST_DAYS * DAY, now).map(week), sql` UNION ALL `)}
    UNION ALL
    SELECT z.* FROM (
      SELECT ${COLUMNS} FROM ${T} x
      WHERE ${keep} AND ${mayRead(viewer)} AND ${after(from, 1)} AND (x.created_at < ${fresh} OR ${after(from, BOOST)})
      ${BY_HEARTS} LIMIT ${take}) z
    WHERE z.at < ${fresh}`;
}

/** One book's reviews or highlights by others that this viewer may see, counted up to COUNT_MAX (the browser knows my own). */
async function totalOf(viewer: string | null, b: Browse): Promise<number> {
  const { rows } = await sql<{ n: number }>`
    SELECT count(*)::int AS n FROM (SELECT 1 FROM ${TABLE[b.kind]} x WHERE x.work_id = ${b.book}::uuid AND x.user_id IS DISTINCT FROM ${viewer}::uuid AND ${wanted(viewer, b)} AND ${mayRead(viewer)} LIMIT ${COUNT_MAX}) y`.execute(db);
  return rows[0].n;
}

export async function browsePage(viewer: string | null, b: Browse, before: string | null, limit: number, { quiet = false } = {}): Promise<ActivityPage> {
  if ((b.who === "following" && !viewer) || [b.book ?? [], b.books ?? []].flat().some((x) => !UUID_RE.test(x))) return { items: [], people: [], books: [], next: null };
  const n = pageSize(limit);
  const from = cursorOf(before);
  const now = from?.now ?? Date.now();
  const score = b.sort === "popular" ? sql`y.hearts * CASE WHEN y.at >= ${new Date(now - BOOST_DAYS * DAY)}::timestamptz THEN ${sql.lit(BOOST)} ELSE 1 END` : sql`0`;
  const [{ rows }, total] = await Promise.all([
    sql<Scored>`
      ${b.who === "following" ? sql`WITH ${followed(viewer)}` : sql``}
      SELECT y.id, ${micros(sql`y.at`)} AS us, (${score})::int AS score FROM (${candidates(viewer, b, from, now, n + 1, quiet)}) y
      ORDER BY 3 DESC, y.at DESC, y.id DESC LIMIT ${n + 1}`.execute(db),
    b.book && b.who === "everyone" && !from ? totalOf(viewer, b) : undefined,
  ]);
  const page = rows.slice(0, n);
  const last = page.at(-1);
  const kind = b.kind === "reviews" ? ("log" as const) : ("highlight" as const);
  return {
    ...(await cardsOf(viewer, page.map((r) => ({ kind, id: r.id, at: ms(r.us) })), { reviews: b.kind === "reviews" })),
    next: rows.length > n && last ? cursorFor(last, now) : null,
    total,
  };
}

const BOOKS_MAX = 200;
/** Above this a book's own counter (library.work_stats) is shown: it also counts the few this viewer may not see. */
const EXACT_MAX = 20;

/** The books in such a list, most items first (the book filter). */
export async function browseBooks(viewer: string | null, b: Browse): Promise<BrowseBooks> {
  if (b.who === "following" && !viewer) return { counts: [], books: [] };
  const counter = b.kind === "reviews" ? sql`s.review_count` : sql`s.highlight_count`;
  const { rows } =
    b.who === "following" || (b.kind === "reviews" && b.video)
      ? await sql<{ id: string; n: number }>`
          ${b.who === "following" ? sql`WITH ${followed(viewer)}` : sql``}
          SELECT x.work_id AS id, count(*)::int AS n FROM ${TABLE[b.kind]} x
          ${b.who === "following" ? sql`JOIN who w ON w.id = x.user_id` : sql``}
          WHERE ${wanted(viewer, b)} AND ${mayRead(viewer)} GROUP BY 1 ORDER BY 2 DESC, max(x.created_at) DESC LIMIT ${BOOKS_MAX}`.execute(db)
      : await sql<{ id: string; n: number }>`
          SELECT t.id, CASE WHEN c.n > ${EXACT_MAX} THEN t.stored ELSE c.n END AS n
          FROM (SELECT s.work_id AS id, ${counter} AS stored FROM library.work_stats s WHERE ${counter} > 0 ORDER BY ${counter} DESC, s.work_id LIMIT ${BOOKS_MAX}) t
          CROSS JOIN LATERAL (
            SELECT count(*)::int AS n FROM (
              SELECT 1 FROM ${TABLE[b.kind]} x WHERE x.work_id = t.id AND ${wanted(viewer, b)} AND ${mayRead(viewer)} LIMIT ${EXACT_MAX + 1}) y) c
          WHERE c.n > 0 ORDER BY 2 DESC, t.id`.execute(db);
  const all = rows.length ? (await getWorkHitsAsAsked(rows.map((r) => r.id))).map(bookFromHit) : [];
  // The list itself leaves these out too (feed.ts cardsOf).
  const books = all.filter((x) => capsOf(x.type)[b.kind === "reviews" ? "review" : "highlight"]);
  const ok = new Set(books.map((x) => x.id));
  return { counts: rows.filter((r) => ok.has(r.id)).map((r) => [r.id, r.n]), books };
}

/** One highlight, for its own page: mine, or a public one I may see; otherwise nothing. */
export async function highlightPage(viewer: string | null, id: string): Promise<ActivityPage> {
  const { rows } = UUID_RE.test(id)
    ? await sql<{ id: string; at: Date }>`
        SELECT x.id, x.created_at AS at FROM library.highlight x
        WHERE x.id = ${id}::uuid AND x.deleted_at IS NULL
          AND (x.user_id = ${viewer}::uuid OR (${SHOWN.highlights} AND ${mayRead(viewer)}))`.execute(db)
    : { rows: [] };
  return { ...(await cardsOf(viewer, rows.map((r) => ({ kind: "highlight", id: r.id, at: r.at.getTime() })))), next: null };
}

/** One review or finished book, for its own page, by the same rule. A book under way or put down (no `feed_at`) is only its reader's. */
export async function logPage(viewer: string | null, id: string): Promise<ActivityPage> {
  const { rows } = UUID_RE.test(id)
    ? await sql<{ id: string; at: Date }>`
        SELECT x.id, x.created_at AS at FROM library.log x
        WHERE x.id = ${id}::uuid AND x.deleted_at IS NULL AND (x.user_id = ${viewer}::uuid OR (x.feed_at IS NOT NULL AND x.hidden_at IS NULL AND ${mayRead(viewer)}))`.execute(db)
    : { rows: [] };
  return { ...(await cardsOf(viewer, rows.map((r) => ({ kind: "log", id: r.id, at: r.at.getTime() })))), next: null };
}
