import "server-only";
import { type RawBuilder, sql } from "kysely";
import { NAMES_MAX, type PeoplePage, type Who } from "@/lib/activity";
import { db } from "@/server/db";
import { ReaderError } from "./error";
import { notBlocked } from "./groups";
import { type Placed, cut, micros, pageSize, readCursor } from "./paging";

/** Names: who is on a card, and lists of people. */

type Row = { id: string; handle: string; name: string; is_demo: boolean; is_private: boolean; reviews: number; followers: number; open: boolean };
const COLUMNS = sql`u.id, u.handle::text AS handle, coalesce(u.display_name, u.handle::text) AS name, u.is_demo, u.is_private,
  coalesce(s.reviews, 0) AS reviews, coalesce(s.followers, 0) AS followers`;
const FROM = sql`identity.app_user u LEFT JOIN library.user_stats s ON s.user_id = u.id`;
const LIVE = sql`u.deleted_at IS NULL AND u.handle IS NOT NULL`;

const whoOf = (r: Row): Who => ({
  handle: r.handle,
  name: r.name,
  demo: r.is_demo || undefined,
  private: r.is_private || undefined,
  ...(r.open ? { reviews: r.reviews, followers: r.followers } : {}),
});

/** The people on cards the viewer may see (the caller has checked). */
export async function whoByIds(ids: string[]): Promise<{ id: string; who: Who }[]> {
  if (!ids.length) return [];
  const { rows } = await sql<Row>`SELECT ${COLUMNS}, true AS open FROM ${FROM} WHERE u.id = ANY(${ids}::uuid[])`.execute(db);
  return rows.map((r) => ({ id: r.id, who: whoOf(r) }));
}

export const HANDLE_RE = /^[a-z0-9_.]{3,30}$/;
export const cleanHandle = (h: string) => h.trim().toLowerCase().replace(/^@/, "");

/** Names for these handles, a screen's worth in one request. Someone blocked either way has none. */
export async function namesOf(viewer: string | null, asked: string[]): Promise<{ people: Who[] }> {
  const handles = [...new Set(asked.map(cleanHandle).filter((h) => HANDLE_RE.test(h)))].slice(0, NAMES_MAX);
  if (!handles.length) return { people: [] };
  const { rows } = await sql<Row>`
    SELECT ${COLUMNS}, social.can_view(${viewer}::uuid, u.id) AS open
    FROM ${FROM} WHERE u.handle = ANY(${handles}::citext[]) AND ${LIVE} AND ${notBlocked(viewer, sql`u.id`)}`.execute(db);
  return { people: rows.map(whoOf) };
}

/** The reader behind a profile address, and whether the viewer may see more than the name. Blocked = not there. */
export async function readerBy(viewer: string | null, handle: string): Promise<(Row & { bio: string | null; profile: { location?: unknown } | null }) | null> {
  const h = cleanHandle(handle);
  if (!HANDLE_RE.test(h)) return null;
  const { rows } = await sql<Row & { bio: string | null; profile: { location?: unknown } | null }>`
    SELECT ${COLUMNS}, u.bio, u.profile, social.can_view(${viewer}::uuid, u.id) AS open
    FROM ${FROM} WHERE u.handle = ${h} AND ${LIVE} AND ${notBlocked(viewer, sql`u.id`)}`.execute(db);
  return rows[0] ?? null;
}
export const asWho = whoOf;

/** Followers, or whom they follow, newest first. A private account's lists are for those who may see it. */
export async function followList(viewer: string | null, handle: string, list: "followers" | "following", before: string | null, limit: number): Promise<PeoplePage> {
  const them = await readerBy(viewer, handle);
  if (!them) throw new ReaderError(404, "Reader not found.");
  if (!them.open) return { people: [], next: null };
  const n = pageSize(limit);
  const from = readCursor(before);
  const [one, other]: RawBuilder<unknown>[] = list === "followers" ? [sql`f.followee_id`, sql`f.follower_id`] : [sql`f.follower_id`, sql`f.followee_id`];
  const { rows } = await sql<Row & Placed>`
    SELECT ${COLUMNS}, social.can_view(${viewer}::uuid, u.id) AS open, ${micros(sql`p.created_at`)} AS us
    FROM (SELECT ${other} AS id, f.created_at FROM social.follow f
          WHERE ${one} = ${them.id}::uuid AND f.status = 'accepted' ${from ? sql`AND (f.created_at, ${other}) < (${from.at}, ${from.id}::uuid)` : sql``}
            AND EXISTS (SELECT 1 FROM identity.app_user o WHERE o.id = ${other} AND o.deleted_at IS NULL AND o.handle IS NOT NULL) AND ${notBlocked(viewer, other)}
          ORDER BY f.created_at DESC, ${other} DESC LIMIT ${n + 1}) p
    JOIN identity.app_user u ON u.id = p.id LEFT JOIN library.user_stats s ON s.user_id = u.id
    ORDER BY p.created_at DESC, p.id DESC`.execute(db);
  const { page, next } = cut(rows, n);
  return { people: page.map((r) => ({ ...whoOf(r), handle: r.id === viewer ? "me" : r.handle })), next };
}
