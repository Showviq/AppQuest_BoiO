import "server-only";
import { type RawBuilder, sql } from "kysely";
import { ACTIVITY_MAX, ACTIVITY_PAGE, type ActivityPage, type Browse, type BrowseBooks } from "@/lib/activity";
import { bookFromHit } from "@/lib/catalog-book";
import { UUID_RE } from "@/lib/reader-data";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { db } from "@/server/db";
import { type CardKey, cardsOf } from "./feed";

/**
 * Community › Reviews and Highlights (D-094): every reader's public reviews or highlights, a page at a time.
 * Popular = most hearts, those of older than 30 days counting a quarter. My own reviews are left out, as in
 * Activity; my highlights are in (they carry their own menu).
 */

/** Filters from the query string; anything unknown is the default. */
export function browseOf(q: URLSearchParams): Browse {
  const who = q.get("who") === "following" ? "following" : "everyone";
  const sort = q.get("sort");
  return {
    kind: q.get("kind") === "highlights" ? "highlights" : "reviews",
    who,
    sort: sort === "popular" || sort === "recent" ? sort : who === "everyone" ? "popular" : "recent",
    book: q.get("book"),
    video: q.get("video") === "1",
  };
}

/** The rows a list is made of: `x` with id, at, hearts, work_id. */
function rowsOf(viewer: string | null, b: Browse): RawBuilder<unknown> {
  const mayRead = (owner: RawBuilder<unknown>) =>
    b.who === "following"
      ? sql`EXISTS (SELECT 1 FROM social.follow f WHERE f.follower_id = ${viewer}::uuid AND f.followee_id = ${owner} AND f.status = 'accepted') AND social.can_view(${viewer}::uuid, ${owner})`
      : sql`social.can_view(${viewer}::uuid, ${owner})`;
  return b.kind === "reviews"
    ? sql`
      SELECT l.id, date_trunc('milliseconds', l.created_at) AS at, l.heart_count AS hearts, l.work_id
      FROM library.log l JOIN identity.app_user u ON u.id = l.user_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL
      WHERE l.review IS NOT NULL AND l.deleted_at IS NULL AND l.hidden_at IS NULL AND l.user_id IS DISTINCT FROM ${viewer}::uuid
        ${b.video ? sql`AND l.video_id IS NOT NULL` : sql``} AND ${mayRead(sql`l.user_id`)}`
    : sql`
      SELECT h.id, date_trunc('milliseconds', h.created_at) AS at, h.heart_count AS hearts, h.work_id
      FROM library.highlight h JOIN identity.app_user u ON u.id = h.user_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL
      WHERE h.visibility = 'public' AND h.deleted_at IS NULL AND h.hidden_at IS NULL AND ${mayRead(sql`h.user_id`)}`;
}

/** "<score>_<ms>_<id>_<ms the first page was asked>": ages are counted from the same moment on every page, or items would change places between two. */
function cursorOf(x: string | null) {
  const [score, ms, id, asked] = (x ?? "").split("_");
  const [s, at, now] = [score, ms, asked].map((v) => (v && /^\d{1,13}$/.test(v) ? Number(v) : NaN));
  return id && UUID_RE.test(id) && s < 2e9 && at < 4e12 && now < 4e12 ? { score: s, at: new Date(at), id, now } : null;
}

export async function browsePage(viewer: string | null, b: Browse, before: string | null, limit: number): Promise<ActivityPage> {
  if ((b.who === "following" && !viewer) || (b.book && !UUID_RE.test(b.book))) return { items: [], people: [], books: [], next: null };
  const n = Math.min(ACTIVITY_MAX, Math.max(1, Math.trunc(limit) || ACTIVITY_PAGE));
  const from = cursorOf(before);
  const now = from?.now ?? Date.now();
  const score = b.sort === "popular" ? sql`(x.hearts * CASE WHEN x.at >= ${new Date(now - 30 * 86_400_000)}::timestamptz THEN 4 ELSE 1 END)` : sql`0`;
  const { rows } = await sql<Omit<CardKey, "kind"> & { score: number }>`
    SELECT * FROM (SELECT x.id, x.at, ${score}::int AS score FROM (${rowsOf(viewer, b)}) x ${b.book ? sql`WHERE x.work_id = ${b.book}::uuid` : sql``}) y
    ${from ? sql`WHERE (y.score, y.at, y.id) < (${from.score}::int, ${from.at}::timestamptz, ${from.id}::uuid)` : sql``}
    ORDER BY y.score DESC, y.at DESC, y.id DESC LIMIT ${n + 1}`.execute(db);
  const page = rows.slice(0, n);
  const last = page.at(-1);
  const kind = b.kind === "reviews" ? ("log" as const) : ("highlight" as const);
  return {
    ...(await cardsOf(viewer, page.map((r) => ({ kind, id: r.id, at: r.at })))),
    next: rows.length > n && last ? `${last.score}_${last.at.getTime()}_${last.id}_${now}` : null,
  };
}

const BOOKS_MAX = 200;
export async function browseBooks(viewer: string | null, b: Browse): Promise<BrowseBooks> {
  if (b.who === "following" && !viewer) return { counts: [], books: [] };
  const { rows } = await sql<{ id: string; n: number }>`
    SELECT x.work_id AS id, count(*)::int AS n FROM (${rowsOf(viewer, b)}) x GROUP BY 1 ORDER BY 2 DESC, max(x.at) DESC LIMIT ${BOOKS_MAX}`.execute(db);
  return { counts: rows.map((r) => [r.id, r.n]), books: rows.length ? (await getWorkHitsAsAsked(rows.map((r) => r.id))).map(bookFromHit) : [] };
}

/** One highlight, for its own page: mine, or a public one I may see; otherwise nothing. */
export async function highlightPage(viewer: string | null, id: string): Promise<ActivityPage> {
  const { rows } = UUID_RE.test(id)
    ? await sql<{ id: string; at: Date }>`
        SELECT h.id, h.created_at AS at FROM library.highlight h JOIN identity.app_user u ON u.id = h.user_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL
        WHERE h.id = ${id}::uuid AND h.deleted_at IS NULL
          AND (h.user_id = ${viewer}::uuid OR (h.visibility = 'public' AND h.hidden_at IS NULL AND social.can_view(${viewer}::uuid, h.user_id)))`.execute(db)
    : { rows: [] };
  return { ...(await cardsOf(viewer, rows.map((r) => ({ kind: "highlight", ...r })))), next: null };
}
