import "server-only";
import { sql } from "kysely";
import { BOOK_CAPS } from "@/lib/book-types";
import { REVIEW_MAX, countChars } from "@/lib/limits";
import { SERIES_AVERAGE_MIN, type SeriesReview, type SeriesSocial, UUID_RE } from "@/lib/reader-data";
import { type SeriesHit, seriesCards } from "@/server/catalog/db";
import { db } from "@/server/db";
import { isShared } from "./kept-private";
import { ReaderError } from "./library";

/** Types whose stars don't count, though a reader may have given some before the type was set. */
const UNRATED = Object.entries(BOOK_CAPS).flatMap(([type, caps]) => (caps.rate ? [] : [type]));

/** Hearts and written reviews on a series (D-067). No stars: the average comes from its books' ratings. */

async function seriesOrThrow(id: string): Promise<string> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Series not found.");
  const r = await sql<{ id: string }>`
    SELECT s.id FROM catalog.series s
    WHERE s.id = coalesce((SELECT new_id FROM catalog.redirect WHERE entity_type = 'series' AND old_id = ${id}::uuid LIMIT 1), ${id}::uuid)`.execute(db);
  if (!r.rows[0]) throw new ReaderError(404, "Series not found.");
  return r.rows[0].id;
}

const heartCount = async (series: string) =>
  Number((await db.selectFrom("library.series_heart").select((eb) => eb.fn.countAll().as("n")).where("series_id", "=", series).executeTakeFirst())?.n ?? 0);

export async function setSeriesHeart(userId: string, seriesId: string, on: boolean): Promise<number> {
  const series = await seriesOrThrow(seriesId);
  if (on) await db.insertInto("library.series_heart").values({ user_id: userId, series_id: series }).onConflict((oc) => oc.doNothing()).execute();
  else await db.deleteFrom("library.series_heart").where("user_id", "=", userId).where("series_id", "=", series).execute();
  return heartCount(series);
}

/** Write my review of a series, or change the one I have. */
export async function putSeriesReview(userId: string, b: Record<string, unknown>): Promise<string> {
  const id = String(b.id ?? "");
  const review = typeof b.review === "string" ? b.review.trim() : "";
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Review id must be a UUID.");
  if (!review) throw new ReaderError(400, "Write something first.");
  if (countChars(review) > REVIEW_MAX) throw new ReaderError(400, `Review: at most ${REVIEW_MAX} characters.`);
  const series = await seriesOrThrow(String(b.seriesId ?? ""));
  const spoiler = b.spoiler === true;
  const r = await sql<{ id: string }>`
    INSERT INTO library.series_review (id, user_id, series_id, review, has_spoiler) VALUES (${id}, ${userId}, ${series}, ${review}, ${spoiler})
    ON CONFLICT (user_id, series_id) WHERE deleted_at IS NULL
    DO UPDATE SET review = EXCLUDED.review, has_spoiler = EXCLUDED.has_spoiler, updated_at = now()
    RETURNING id`.execute(db);
  return r.rows[0].id;
}

export async function removeSeriesReview(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Not found.");
  const r = await db
    .updateTable("library.series_review")
    .set({ deleted_at: new Date() })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!r.numUpdatedRows) throw new ReaderError(404, "Not found.");
}

type Average = { readers: number; average: number | null };
/** The average reads every rating of every book in the series: worked out once a minute per series, the same for everyone. */
const KEEP_MS = 60_000;
const KEEP_MAX = 500;
const averages = new Map<string, { at: number; value: Promise<Average> }>();

function averageOf(series: string): Promise<Average> {
  const have = averages.get(series);
  if (have && Date.now() - have.at < KEEP_MS) return have.value;
  // Each reader counts once, however many of its books they rated.
  const value = sql<Average>`
    SELECT count(*)::int AS readers, (avg(a) / 2)::float8 AS average FROM (
      SELECT avg(e.rating) AS a FROM library.entry e
      WHERE e.rating IS NOT NULL AND e.work_id IN (
        SELECT se.work_id FROM catalog.series_entry se JOIN catalog.work w ON w.id = se.work_id
        WHERE se.series_id = ${series} AND (w.kind_hint IS NULL OR w.kind_hint <> ALL(${UNRATED}::text[])) AND ${isShared(sql`w.id`)}) GROUP BY e.user_id) x`.execute(db).then((r) => r.rows[0]);
  averages.delete(series);
  averages.set(series, { at: Date.now(), value });
  // Oldest first in a Map: the one asked for longest ago goes.
  if (averages.size > KEEP_MAX) averages.delete(averages.keys().next().value!);
  value.catch(() => averages.get(series)?.value === value && averages.delete(series));
  return value;
}

/** What the series page shows around the books, as this viewer may see it (privacy and blocks applied). */
export async function seriesSocial(viewer: string | null, seriesId: string): Promise<SeriesSocial> {
  const series = await seriesOrThrow(seriesId);
  const [hearts, mine, avg, reviews] = await Promise.all([
    heartCount(series),
    viewer
      ? db.selectFrom("library.series_heart").select("series_id").where("user_id", "=", viewer).where("series_id", "=", series).executeTakeFirst()
      : undefined,
    averageOf(series),
    sql<{ id: string; user_id: string; handle: string; name: string | null; review: string; has_spoiler: boolean; heart_count: number; comment_count: number; comments_off: boolean; created_at: Date }>`
      SELECT r.id, r.user_id, u.handle, u.display_name AS name, r.review, r.has_spoiler, r.heart_count, r.comment_count, r.comments_off, r.created_at
      FROM library.series_review r JOIN identity.app_user u ON u.id = r.user_id AND u.deleted_at IS NULL
      WHERE r.series_id = ${series} AND r.deleted_at IS NULL AND r.hidden_at IS NULL AND social.can_view(${viewer}::uuid, r.user_id)
      ORDER BY (r.user_id IS NOT DISTINCT FROM ${viewer}::uuid) DESC, r.heart_count DESC, r.created_at DESC
      LIMIT 100`.execute(db),
  ]);
  const { readers, average } = avg;
  return {
    hearts,
    hearted: !!mine,
    raters: readers,
    average: average != null && readers >= SERIES_AVERAGE_MIN ? Math.round(average * 10) / 10 : null,
    reviews: reviews.rows.map(
      (r): SeriesReview => ({
        id: r.id,
        handle: r.handle,
        name: r.name ?? r.handle,
        mine: r.user_id === viewer,
        text: r.review,
        spoiler: r.has_spoiler,
        hearts: r.heart_count,
        comments: r.comment_count,
        commentsOff: r.comments_off,
        created: new Date(r.created_at).getTime(),
      }),
    ),
  };
}

/** Fewer hearted series than this make no row. */
const LOVED_MIN = 4;

let loved: { at: number; list: Promise<SeriesHit[]> } | null = null;

/** The most hearted series, for Discover: counted once a minute, the same for everyone. */
export function lovedSeries(): Promise<SeriesHit[]> {
  if (loved && Date.now() - loved.at < KEEP_MS) return loved.list;
  const list = countLoved(12);
  loved = { at: Date.now(), list };
  list.catch(() => loved?.list === list && (loved = null));
  return list;
}

async function countLoved(limit: number): Promise<SeriesHit[]> {
  const top = await sql<{ id: string }>`
    SELECT h.series_id AS id FROM library.series_heart h JOIN catalog.series s ON s.id = h.series_id
    GROUP BY 1 ORDER BY count(*) DESC, max(h.created_at) DESC LIMIT ${limit}`.execute(db);
  const ids = top.rows.map((r) => r.id);
  if (ids.length < LOVED_MIN) return [];
  const cards = new Map((await seriesCards(ids)).map((c) => [c.id, c]));
  return ids.map((id) => cards.get(id)).filter((c): c is SeriesHit => !!c);
}
