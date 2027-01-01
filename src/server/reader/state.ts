import "server-only";
import { sql } from "kysely";
import type { FollowState, MyState } from "@/lib/reader-data";
import { db } from "@/server/db";
import { ensureHandle, type User } from "@/server/store/users";
import { myLibrary } from "./library";
import { myLogs } from "./logs";
import { myHighlights } from "./highlights";
import { myShelves } from "./shelves";
import { unreadCount } from "./talk";

/** Newest first. Someone with more waiting sees the rest as they answer these. */
const REQUESTS_MAX = 200;

/** Everything short: whom I follow, who asks to follow me, and the ids of what I hearted and saved. One round trip. */
async function myMarks(userId: string) {
  type Ids = string[] | null;
  const list = (rows: ReturnType<typeof sql>) => sql<Ids>`(SELECT json_agg(x.id) FROM (${rows}) x)`;
  const { rows } = await sql<{ follows: [string, string][] | null; requests: { handle: string; at: number }[] | null; followers: number; hearts: Ids; series_hearts: Ids; highlight_hearts: Ids; saved: Ids; unread: number }>`
    SELECT (SELECT json_agg(json_build_array(u.handle, f.status)) FROM social.follow f JOIN identity.app_user u ON u.id = f.followee_id
             WHERE f.follower_id = ${userId} AND u.deleted_at IS NULL AND u.handle IS NOT NULL) AS follows,
           (SELECT json_agg(json_build_object('handle', r.handle, 'at', r.at) ORDER BY r.at DESC) FROM (
              SELECT u.handle, floor(extract(epoch FROM f.created_at) * 1000) AS at FROM social.follow f JOIN identity.app_user u ON u.id = f.follower_id
              WHERE f.followee_id = ${userId} AND f.status = 'pending' AND u.deleted_at IS NULL AND u.handle IS NOT NULL
              ORDER BY f.created_at DESC LIMIT ${REQUESTS_MAX}) r) AS requests,
           coalesce((SELECT s.followers FROM library.user_stats s WHERE s.user_id = ${userId}), 0) AS followers,
           ${list(sql`SELECT log_id AS id FROM library.log_heart WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 2000`)} AS hearts,
           ${list(sql`SELECT review_id AS id FROM library.series_review_heart WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 500`)} AS series_hearts,
           ${list(sql`SELECT highlight_id AS id FROM library.highlight_heart WHERE user_id = ${userId} ORDER BY created_at DESC LIMIT 2000`)} AS highlight_hearts,
           ${list(sql`SELECT v.shelf_id AS id FROM social.shelf_save v JOIN social.shelf s ON s.id = v.shelf_id WHERE v.user_id = ${userId} AND s.deleted_at IS NULL ORDER BY v.saved_at DESC`)} AS saved,
           ${unreadCount(userId)} AS unread`.execute(db);
  const r = rows[0];
  return {
    follows: Object.fromEntries((r.follows ?? []).map(([handle, status]): [string, FollowState] => [handle, status === "accepted" ? "following" : "requested"])),
    requests: r.requests ?? [],
    followers: r.followers,
    hearts: [...(r.hearts ?? []), ...(r.series_hearts ?? [])],
    highlightHearts: r.highlight_hearts ?? [],
    savedShelves: r.saved ?? [],
    unread: r.unread,
  };
}

/** Two queries at a time: this is asked with every page load, and the whole server has five connections. */
export async function myState(user: User): Promise<MyState> {
  const mine = async () => ({ handle: await ensureHandle(user), library: await myLibrary(user.id), highlights: await myHighlights(user.id) });
  const rest = async () => ({ ...(await myMarks(user.id)), logs: await myLogs(user.id), shelves: await myShelves(user.id) });
  const [a, b] = await Promise.all([mine(), rest()]);
  return { isPrivate: user.isPrivate, accountDays: Math.floor((Date.now() - Date.parse(user.createdAt)) / 86_400_000), ...a, ...b };
}
