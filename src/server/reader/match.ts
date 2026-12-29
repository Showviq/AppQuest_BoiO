import "server-only";
import { type RawBuilder, sql } from "kysely";
import { db } from "@/server/db";
import { UUID_RE } from "@/lib/reader-data";
import {
  type BookReader,
  type BookReaderFaces,
  type BookReaderPage,
  type BookReaderStatus,
  FIND_MIN,
  type FavouritesReader,
  MATCH_MIN,
  type PopularReviewer,
  READING_IDLE_DAYS,
  type ReaderCard,
  type ReaderMatches,
  type SameBookReader,
  type SimilarReader,
  type TasteCompare,
  UNDATED_PAGE,
  type UndatedPage,
} from "@/lib/reader-match";
import { ReaderError, fromHalf } from "./library";

/**
 * Finding readers through books (D-079): who shares my taste, who reads the same book now, who has read
 * a book. Rules for every list here: `shown()` (may the viewer see them, and do they want to be listed).
 *
 * Bounded by design: at most MINE of my books, the newest PER_BOOK readers of each (index
 * entry_work_status), and visibility checked on the best POOL only, so cost doesn't grow with a book's fame.
 *
 * A group's Members list passes `among`, a query of user ids, to match inside the group only.
 */

const MINE = 150;
const PER_BOOK = 300;
const POOL = 200;
const LIST = 30;
/** Reviews are popular by the hearts on the newest this many activities, so new reviewers get a turn. */
const RECENT_ACTIVITY = 5000;

/**
 * Books whose readers may be matched and listed. A sacred text is read in private (lib/book-types.ts `shared`), so it
 * neither brings readers together nor shows under "books in common".
 */
const isShared = (work: RawBuilder<unknown>) => sql`NOT EXISTS (SELECT 1 FROM catalog.work pw WHERE pw.id = ${work} AND pw.kind_hint = 'scripture')`;

type Viewer = string | null;
/** `limit`: how many at most. `among`: SQL for the user ids to match within, e.g. sql`SELECT user_id FROM …`. */
export type MatchOptions = { limit?: number; among?: RawBuilder<unknown> };

type CardRow = { id: string; handle: string; name: string; avatar_key: string | null; avatar_version: number; is_demo: boolean; is_private: boolean; books_read: number };
const CARD = sql`u.id, u.handle::text AS handle, coalesce(u.display_name, u.handle::text) AS name, u.avatar_key, u.avatar_version, u.is_demo, u.is_private,
  coalesce((SELECT st.books_read FROM library.user_stats st WHERE st.user_id = u.id), 0) AS books_read`;

const card = (r: CardRow): ReaderCard => ({
  handle: r.handle,
  name: r.name,
  avatar: r.avatar_key ? `/api/avatar/${r.id}?v=${r.avatar_version}` : undefined,
  demo: r.is_demo || undefined,
  private: r.is_private || undefined,
  books: r.books_read,
});

/** `u` may be listed for this viewer: visible to them (privacy, blocks) and not switched off in Settings. */
const shown = (viewer: Viewer) => sql`u.deleted_at IS NULL AND u.handle IS NOT NULL AND u.show_in_readers AND social.can_view(${viewer}::uuid, u.id)`;
/** People I already follow come after the ones I could still meet. */
const followed = (viewer: Viewer) => sql`EXISTS (SELECT 1 FROM social.follow f WHERE f.follower_id = ${viewer}::uuid AND f.followee_id = u.id)`;
const progressAt = sql`coalesce(e.last_progress_at, e.updated_at)`;
const active = sql`${progressAt} > now() - make_interval(days => ${READING_IDLE_DAYS}::int)`;

/** Other readers' entries `e` for each of my books `m`, in the group or the newest of everyone's. */
const othersOf = (viewer: string, status: BookReaderStatus, among?: RawBuilder<unknown>, extra: RawBuilder<unknown> = sql`true`) =>
  among
    ? sql`JOIN library.entry e ON e.work_id = m.work_id AND e.status = ${status} AND e.user_id <> ${viewer} AND ${extra} AND e.user_id IN (${among})`
    : sql`CROSS JOIN LATERAL (
        SELECT e.* FROM library.entry e WHERE e.work_id = m.work_id AND e.status = ${status} AND e.user_id <> ${viewer} AND ${extra}
        ORDER BY e.updated_at DESC LIMIT ${PER_BOOK}) e`;

/** Most books in common; a rare book in common counts more, and so do ratings that agree. */
export async function similarTaste(viewer: string, { limit = LIST, among }: MatchOptions = {}): Promise<SimilarReader[]> {
  const { rows } = await sql<CardRow & { common: number; alike: boolean }>`
    WITH mine AS MATERIALIZED (
      SELECT work_id, rating FROM library.entry WHERE user_id = ${viewer} AND status = 'read' AND ${isShared(sql`work_id`)}
      ORDER BY (favourite_pos IS NOT NULL) DESC, rating DESC NULLS LAST, updated_at DESC LIMIT ${MINE}
    ), scored AS (
      SELECT e.user_id, count(*)::int AS common,
             count(m.rating + e.rating) >= 3 AND avg(abs(m.rating - e.rating)) <= 1.5 AS alike,
             sum(CASE WHEN abs(m.rating - e.rating) <= 2 THEN 1.5 WHEN abs(m.rating - e.rating) >= 5 THEN 0.3 ELSE 1 END
                 / ln(3 + coalesce(w.read_count, 0))) AS score
      FROM mine m ${othersOf(viewer, "read", among)}
      LEFT JOIN library.work_stats w ON w.work_id = m.work_id
      GROUP BY e.user_id HAVING count(*) >= 2
      ORDER BY score DESC, e.user_id LIMIT ${POOL}
    )
    SELECT ${CARD}, s.common, coalesce(s.alike, false) AS alike
    FROM scored s JOIN identity.app_user u ON u.id = s.user_id
    WHERE ${shown(viewer)}
    ORDER BY ${followed(viewer)}, s.score DESC, u.handle LIMIT ${limit}`.execute(db);
  return rows.map((r) => ({ ...card(r), common: r.common, alike: r.alike }));
}

/** Reading one of the books I am reading, and still at it. */
export async function readingTheSame(viewer: string, { limit = LIST, among }: MatchOptions = {}): Promise<SameBookReader[]> {
  const { rows } = await sql<CardRow & { work_id: string }>`
    WITH mine AS MATERIALIZED (
      SELECT work_id FROM library.entry WHERE user_id = ${viewer} AND status = 'reading' AND ${isShared(sql`work_id`)} ORDER BY updated_at DESC LIMIT 20
    ), found AS (
      SELECT * FROM (
        SELECT DISTINCT ON (e.user_id) e.user_id, m.work_id, ${progressAt} AS at
        FROM mine m ${othersOf(viewer, "reading", among, active)}
        ORDER BY e.user_id, ${progressAt} DESC) x
      ORDER BY at DESC LIMIT ${POOL}
    )
    SELECT ${CARD}, f0.work_id FROM found f0 JOIN identity.app_user u ON u.id = f0.user_id
    WHERE ${shown(viewer)}
    ORDER BY ${followed(viewer)}, f0.at DESC, u.handle LIMIT ${limit}`.execute(db);
  return rows.map((r) => ({ ...card(r), bookId: r.work_id }));
}

/** Read the books in my Favourite 10. */
export async function readMyFavourites(viewer: string, { limit = LIST, among }: MatchOptions = {}): Promise<FavouritesReader[]> {
  const { rows } = await sql<CardRow & { ids: string[] }>`
    WITH mine AS MATERIALIZED (
      SELECT work_id, favourite_pos FROM library.entry WHERE user_id = ${viewer} AND favourite_pos IS NOT NULL AND ${isShared(sql`work_id`)}
    ), found AS (
      SELECT e.user_id, array_agg(m.work_id::text ORDER BY m.favourite_pos) AS ids, avg(e.rating) AS liked
      FROM mine m ${othersOf(viewer, "read", among)}
      GROUP BY e.user_id ORDER BY count(*) DESC, avg(e.rating) DESC NULLS LAST, e.user_id LIMIT ${POOL}
    )
    SELECT ${CARD}, f0.ids FROM found f0 JOIN identity.app_user u ON u.id = f0.user_id
    WHERE ${shown(viewer)}
    ORDER BY ${followed(viewer)}, cardinality(f0.ids) DESC, f0.liked DESC NULLS LAST, u.handle LIMIT ${limit}`.execute(db);
  return rows.map((r) => ({ ...card(r), bookIds: r.ids }));
}

/** Who wrote the reviews readers liked lately. */
export async function popularReviewers(viewer: Viewer, { limit = LIST }: { limit?: number } = {}): Promise<PopularReviewer[]> {
  const { rows } = await sql<CardRow & { reviews: number; hearts: number }>`
    WITH recent AS (
      SELECT object_id, verb FROM social.activity WHERE deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ${RECENT_ACTIVITY}
    ), found AS (
      SELECT l.user_id, count(*)::int AS reviews, sum(l.heart_count)::int AS hearts
      FROM recent r JOIN library.log l ON l.id = r.object_id
      WHERE r.verb = 'reviewed' AND l.review IS NOT NULL AND l.deleted_at IS NULL AND l.hidden_at IS NULL AND l.user_id IS DISTINCT FROM ${viewer}::uuid
      GROUP BY l.user_id HAVING sum(l.heart_count) > 0 ORDER BY sum(l.heart_count) + 2 * count(*) DESC, l.user_id LIMIT ${POOL}
    )
    SELECT ${CARD}, f0.reviews, f0.hearts FROM found f0 JOIN identity.app_user u ON u.id = f0.user_id
    WHERE ${shown(viewer)}
    ORDER BY f0.hearts + 2 * f0.reviews DESC, u.handle LIMIT ${limit}`.execute(db);
  return rows.map((r) => ({ ...card(r), reviews: r.reviews, hearts: r.hearts }));
}

const enough = <T>(list: T[]) => (list.length < MATCH_MIN ? [] : list);

/** The Readers tab. A section with too few readers comes back empty. */
export async function readerMatches(viewer: Viewer): Promise<ReaderMatches> {
  const [similar, reading, favourites, popular] = await Promise.all([
    viewer ? similarTaste(viewer) : [],
    viewer ? readingTheSame(viewer) : [],
    viewer ? readMyFavourites(viewer) : [],
    popularReviewers(viewer),
  ]);
  // The same faces would lead both lists: in favourites, the first readers of Similar taste go last.
  const lead = new Set(similar.slice(0, 8).map((r) => r.handle));
  const fresh = [...favourites.filter((r) => !lead.has(r.handle)), ...favourites.filter((r) => lead.has(r.handle))];
  return { similar: enough(similar), reading: enough(reading), favourites: enough(fresh), popular: enough(popular) };
}

/**
 * Search every reader by name or handle. As on Instagram (D-018), a private reader can be found so that
 * someone can ask to follow them, but only as a name; blocked readers can't be found, either way.
 */
export async function findReaders(viewer: Viewer, query: string): Promise<{ readers: ReaderCard[] }> {
  const q = query.trim().replace(/^@/, "").slice(0, 60);
  if ([...q].length < FIND_MIN) return { readers: [] };
  const like = q.replace(/[\\%_]/g, "\\$&");
  const name = sql`(coalesce(u.handle::text, '') || ' ' || coalesce(u.display_name, ''))`;
  // Two letters only match where a word starts: the search index knows no pieces shorter than three.
  const found = [...q].length < 3 ? sql`(${name} ILIKE ${`${like}%`} OR ${name} ILIKE ${`% ${like}%`})` : sql`${name} ILIKE ${`%${like}%`}`;
  const { rows } = await sql<CardRow & { open: boolean; location: string | null }>`
    SELECT ${CARD}, social.can_view(${viewer}::uuid, u.id) AS open, u.profile->>'location' AS location
    FROM identity.app_user u
    WHERE u.deleted_at IS NULL AND u.handle IS NOT NULL AND u.id IS DISTINCT FROM ${viewer}::uuid
      AND ${found}
      AND NOT EXISTS (SELECT 1 FROM social.block b
                      WHERE (b.blocker_id = u.id AND b.blocked_id = ${viewer}::uuid) OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = u.id))
    ORDER BY (u.handle::text ILIKE ${`${like}%`} OR u.display_name ILIKE ${`${like}%`}) DESC, u.handle LIMIT ${LIST}`.execute(db);
  return { readers: rows.map((r) => (r.open ? { ...card(r), location: r.location ?? undefined } : { ...card(r), books: undefined })) };
}

/** A book's list ends here: beyond it, nobody scrolls. */
const BOOK_POOL = 500;
const BOOK_PAGE = 50;
const FACES = 5;

/** Readers of a book, people I follow first, then the newest. */
async function bookReaderPage(viewer: Viewer, workId: string, status: BookReaderStatus, offset: number, limit: number, pool: number): Promise<BookReaderPage> {
  const now = status === "reading" ? active : sql`true`;
  const open = isShared(sql`${workId}::uuid`);
  const { rows } = await sql<CardRow & { rating: number | null; review_id: string | null }>`
    WITH mine AS (
      SELECT e.user_id, e.rating, e.updated_at, true AS friend
      FROM social.follow f JOIN library.entry e ON e.user_id = f.followee_id AND e.work_id = ${workId} AND e.status = ${status}
      WHERE f.follower_id = ${viewer}::uuid AND f.status = 'accepted' AND ${now} AND ${open}
      ORDER BY e.updated_at DESC LIMIT ${pool}
    ), others AS (
      SELECT e.user_id, e.rating, e.updated_at, false AS friend
      FROM library.entry e JOIN identity.app_user o ON o.id = e.user_id AND NOT o.is_private AND o.show_in_readers AND o.deleted_at IS NULL
      WHERE e.work_id = ${workId} AND e.status = ${status} AND ${now} AND ${open} AND e.user_id IS DISTINCT FROM ${viewer}::uuid
        AND NOT EXISTS (SELECT 1 FROM social.follow f WHERE f.follower_id = ${viewer}::uuid AND f.followee_id = e.user_id AND f.status = 'accepted')
      ORDER BY e.updated_at DESC LIMIT ${pool}
    ), page AS (
      SELECT ${CARD}, p.rating, p.friend, p.updated_at
      FROM (SELECT * FROM mine UNION ALL SELECT * FROM others) p JOIN identity.app_user u ON u.id = p.user_id
      WHERE ${shown(viewer)}
      ORDER BY p.friend DESC, p.updated_at DESC, u.handle OFFSET ${offset} LIMIT ${limit + 1}
    )
    SELECT page.*, (SELECT l.id FROM library.log l WHERE l.user_id = page.id AND l.work_id = ${workId} AND l.review IS NOT NULL
                      AND l.deleted_at IS NULL AND l.hidden_at IS NULL ORDER BY l.is_earlier, l.created_at DESC LIMIT 1) AS review_id
    FROM page ORDER BY friend DESC, updated_at DESC, handle`.execute(db);
  const readers = rows.slice(0, limit).map((r): BookReader => ({ ...card(r), rating: fromHalf(r.rating), reviewId: r.review_id ?? undefined }));
  return { readers, more: rows.length > limit };
}

const bookId = (id: string) => {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Book not found.");
  return id;
};

/** The first faces under "Reading now" and "Read by". */
export async function bookReaderFaces(viewer: Viewer, workId: string): Promise<BookReaderFaces> {
  const id = bookId(workId);
  const [reading, read] = await Promise.all([bookReaderPage(viewer, id, "reading", 0, FACES, 40), bookReaderPage(viewer, id, "read", 0, FACES, 40)]);
  return { reading, read };
}

/** One page of the full list. */
export async function bookReaders(viewer: Viewer, workId: string, status: BookReaderStatus, page: number) {
  const n = Number.isInteger(page) && page > 0 ? Math.min(page, (2 * BOOK_POOL) / BOOK_PAGE) : 0;
  return bookReaderPage(viewer, bookId(workId), status, n * BOOK_PAGE, BOOK_PAGE, BOOK_POOL);
}

const COMPARE = 100;

/**
 * Their library beside mine. Empty (not an error) when there is nothing I may see: signed out, my own
 * profile, private, blocked, or switched off in their Settings.
 */
export async function tasteCompare(viewer: Viewer, handle: string): Promise<TasteCompare> {
  const h = handle.trim().toLowerCase();
  if (!viewer || !/^[a-z0-9_.]{3,30}$/.test(h)) return { both: [], loved: [] };
  const them = (await sql<{ id: string }>`SELECT u.id FROM identity.app_user u WHERE u.handle = ${h} AND u.id <> ${viewer} AND ${shown(viewer)}`.execute(db)).rows[0]?.id;
  if (!them) return { both: [], loved: [] };
  const [both, loved] = await Promise.all([
    sql<{ work_id: string; mine: number | null; theirs: number | null }>`
      SELECT e.work_id, m.rating AS mine, e.rating AS theirs
      FROM library.entry e JOIN library.entry m ON m.user_id = ${viewer} AND m.work_id = e.work_id AND m.status = 'read'
      WHERE e.user_id = ${them} AND e.status = 'read' AND ${isShared(sql`e.work_id`)}
      ORDER BY (m.rating IS NOT NULL AND e.rating IS NOT NULL) DESC, coalesce(m.rating, 0) + coalesce(e.rating, 0) DESC, e.work_id LIMIT ${COMPARE}`.execute(db),
    sql<{ work_id: string; rating: number | null }>`
      SELECT e.work_id, e.rating FROM library.entry e
      WHERE e.user_id = ${them} AND (e.rating >= 8 OR e.favourite_pos IS NOT NULL) AND ${isShared(sql`e.work_id`)}
        AND NOT EXISTS (SELECT 1 FROM library.entry m WHERE m.user_id = ${viewer} AND m.work_id = e.work_id AND m.status IN ('read', 'reading', 'not_finished'))
      ORDER BY e.favourite_pos NULLS LAST, e.rating DESC NULLS LAST, e.work_id LIMIT ${COMPARE}`.execute(db),
  ]);
  return {
    both: both.rows.map((r) => ({ bookId: r.work_id, mine: fromHalf(r.mine), theirs: fromHalf(r.theirs) })),
    loved: loved.rows.map((r) => ({ bookId: r.work_id, rating: fromHalf(r.rating) })),
  };
}

/**
 * Read, with no finish date the viewer could be shown: what the dated list on a profile leaves out.
 * Whoever may open the profile may see it (can_view); "show me in readers" is about being suggested.
 */
export async function undatedBooks(viewer: Viewer, handle: string, page: number): Promise<UndatedPage> {
  const h = handle.trim().toLowerCase();
  const nothing = { books: [], total: 0, more: false };
  if (!/^[a-z0-9_.]{3,30}$/.test(h)) return nothing;
  const them = (await sql<{ id: string }>`SELECT u.id FROM identity.app_user u WHERE u.handle = ${h} AND u.deleted_at IS NULL AND social.can_view(${viewer}::uuid, u.id)`.execute(db)).rows[0]?.id;
  if (!them) return nothing;
  const at = Number.isInteger(page) && page > 0 && page < 1000 ? page * UNDATED_PAGE : 0;
  const undated = sql`FROM library.entry e WHERE e.user_id = ${them} AND (e.status = 'read' OR e.read_before) AND ${isShared(sql`e.work_id`)}
    AND NOT EXISTS (SELECT 1 FROM library.log l WHERE l.user_id = e.user_id AND l.work_id = e.work_id AND l.state = 'finished'
                    AND l.finished_on IS NOT NULL AND l.deleted_at IS NULL AND l.hidden_at IS NULL)`;
  const [books, count] = await Promise.all([
    sql<{ work_id: string; rating: number | null }>`SELECT e.work_id, e.rating ${undated} ORDER BY e.updated_at DESC, e.work_id OFFSET ${at} LIMIT ${UNDATED_PAGE}`.execute(db),
    sql<{ n: number }>`SELECT count(*)::int AS n ${undated}`.execute(db),
  ]);
  const total = count.rows[0].n;
  return { books: books.rows.map((r) => ({ bookId: r.work_id, rating: fromHalf(r.rating) })), total, more: at + books.rows.length < total && books.rows.length > 0 };
}
