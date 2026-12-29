import "server-only";
import { sql } from "kysely";
import type { ActivityItem, ActivityPage, ProfileList } from "@/lib/activity";
import { capsOf } from "@/lib/book-types";
import { bookFromHit } from "@/lib/catalog-book";
import { OWNED_MAX, type ReaderProfile } from "@/lib/reader-data";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { db } from "@/server/db";
import { ReaderError } from "./error";
import { cardsOf } from "./feed";
import { type Placed, cut, micros, ms, pageSize, readCursor } from "./paging";
import { asWho, readerBy } from "./people";

/** Someone's profile: the top in one answer, then each tab a page at a time when it is opened. */

/** Mutual followers are counted among this many of the people I follow. */
const MUTUAL_POOL = 2000;

export async function readerProfile(viewer: string | null, handle: string): Promise<ReaderProfile> {
  const them = await readerBy(viewer, handle);
  if (!them) throw new ReaderError(404, "Reader not found.");
  const id = them.id;
  const mutuals = viewer
    ? sql<{ name: string; n: number }>`
        SELECT x.name, count(*) OVER ()::int AS n FROM (
          SELECT coalesce(u.display_name, u.handle::text) AS name, m.created_at, u.id
          FROM (SELECT followee_id, created_at FROM social.follow WHERE follower_id = ${viewer}::uuid AND status = 'accepted' LIMIT ${MUTUAL_POOL}) m
          JOIN social.follow f ON f.follower_id = m.followee_id AND f.followee_id = ${id}::uuid AND f.status = 'accepted'
          JOIN identity.app_user u ON u.id = m.followee_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL) x
        ORDER BY x.created_at DESC, x.id LIMIT 2`.execute(db)
    : null;
  const [stats, mutual, rest] = await Promise.all([
    // A private account's numbers are private too.
    them.open ? db.selectFrom("library.user_stats").select(["books_read", "followers", "following"]).where("user_id", "=", id).executeTakeFirst() : undefined,
    mutuals,
    them.open
      ? Promise.all([
          sql<{ work_id: string; favourite_pos: number | null }>`
            (SELECT work_id, favourite_pos FROM library.entry WHERE user_id = ${id}::uuid AND favourite_pos IS NOT NULL ORDER BY favourite_pos LIMIT 10)
            UNION ALL
            (SELECT work_id, NULL FROM library.entry WHERE user_id = ${id}::uuid AND is_owned ORDER BY updated_at DESC, work_id LIMIT ${OWNED_MAX})`.execute(db),
          sql<{ reviews: number; highlights: number; shelves: number; mine: number }>`
            SELECT (SELECT count(*)::int FROM social.follow WHERE follower_id = ${viewer}::uuid AND followee_id = ${id}::uuid AND status = 'accepted') AS mine,
                   (SELECT count(*)::int FROM library.log WHERE user_id = ${id}::uuid AND review IS NOT NULL AND deleted_at IS NULL AND hidden_at IS NULL) AS reviews,
                   (SELECT count(*)::int FROM library.highlight WHERE user_id = ${id}::uuid AND visibility = 'public' AND deleted_at IS NULL AND hidden_at IS NULL) AS highlights,
                   (SELECT count(*)::int FROM social.shelf WHERE owner_id = ${id}::uuid AND is_public AND deleted_at IS NULL AND hidden_at IS NULL) AS shelves`.execute(db),
        ])
      : null,
  ]);
  const entries = rest?.[0].rows ?? [];
  const all = entries.length ? (await getWorkHitsAsAsked([...new Set(entries.map((b) => b.work_id))])).map(bookFromHit) : [];
  // Sacred texts they own or read stay theirs (D-121).
  const kept = new Set(all.filter((b) => !capsOf(b.type).shared && id !== viewer).map((b) => b.id));
  const books = entries.filter((b) => !kept.has(b.work_id));
  const featured = books.filter((b) => b.favourite_pos !== null).map((b) => b.work_id);
  const owned = books.filter((b) => b.favourite_pos === null).map((b) => b.work_id);
  const n = rest?.[1].rows[0];
  return {
    who: asWho(them),
    open: them.open,
    bio: them.open ? (them.bio ?? "") : "",
    location: them.open && typeof them.profile?.location === "string" ? them.profile.location : "",
    featured,
    owned,
    counts: {
      read: stats?.books_read ?? 0,
      // Without me: the screen adds me while I follow them, so the number moves as I tap.
      followers: (stats?.followers ?? 0) - (n?.mine ?? 0),
      following: stats?.following ?? 0,
      reviews: n?.reviews ?? 0,
      highlights: n?.highlights ?? 0,
      shelves: n?.shelves ?? 0,
    },
    mutuals: { names: mutual?.rows.map((r) => r.name) ?? [], count: mutual?.rows[0]?.n ?? 0 },
    books: all.filter((b) => !kept.has(b.id)),
  };
}

const KIND: Record<ProfileList, ActivityItem["kind"]> = { diary: "log", reviews: "log", highlights: "highlight", shelves: "shelf" };

/** One tab, newest first; "diary" = finished books by the day they were finished. */
export async function profileItems(viewer: string | null, handle: string, list: ProfileList, before: string | null, limit: number): Promise<ActivityPage> {
  const them = await readerBy(viewer, handle);
  if (!them) throw new ReaderError(404, "Reader not found.");
  if (!them.open) return { items: [], people: [], books: [], next: null };
  const n = pageSize(limit);
  const from = readCursor(before);
  const id = sql`${them.id}::uuid`;
  const older = from ? sql`AND (x.created_at, x.id) < (${from.at}, ${from.id}::uuid)` : sql``;
  const tail = sql`${older} ORDER BY x.created_at DESC, x.id DESC LIMIT ${n + 1}`;
  const query = {
    // A day has no time zone: its cursor is that day's midnight in UTC, both ways.
    diary: sql<Placed>`
      SELECT x.id, ${micros(sql`(x.finished_on::timestamp AT TIME ZONE 'UTC')`)} AS us FROM library.log x
      WHERE x.user_id = ${id} AND x.state = 'finished' AND x.finished_on IS NOT NULL AND x.deleted_at IS NULL AND x.hidden_at IS NULL
        ${from ? sql`AND (x.finished_on, x.id) < ((${from.at} AT TIME ZONE 'UTC')::date, ${from.id}::uuid)` : sql``}
      ORDER BY x.finished_on DESC, x.id DESC LIMIT ${n + 1}`,
    reviews: sql<Placed>`
      SELECT x.id, ${micros(sql`x.created_at`)} AS us FROM library.log x
      WHERE x.user_id = ${id} AND x.review IS NOT NULL AND x.deleted_at IS NULL AND x.hidden_at IS NULL ${tail}`,
    highlights: sql<Placed>`
      SELECT x.id, ${micros(sql`x.created_at`)} AS us FROM library.highlight x
      WHERE x.user_id = ${id} AND x.visibility = 'public' AND x.deleted_at IS NULL AND x.hidden_at IS NULL ${tail}`,
    shelves: sql<Placed>`
      SELECT x.id, ${micros(sql`x.created_at`)} AS us FROM social.shelf x
      WHERE x.owner_id = ${id} AND x.is_public AND x.deleted_at IS NULL AND x.hidden_at IS NULL ${tail}`,
  }[list];
  const { rows } = await query.execute(db);
  const { page, next } = cut(rows, n);
  return { ...(await cardsOf(viewer, page.map((r) => ({ kind: KIND[list], id: r.id, at: ms(r.us) })), { shelfBooks: false, reviews: list === "reviews" })), next };
}
