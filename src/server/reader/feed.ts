import "server-only";
import { type RawBuilder, sql } from "kysely";
import { ART_BOOKS } from "@/components/shelf/cover-art";
import { ACTIVITY_MAX, ACTIVITY_PAGE, type ActivityItem, type ActivityPage, type Who } from "@/lib/activity";
import { bookFromHit } from "@/lib/catalog-book";
import { UUID_RE } from "@/lib/reader-data";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { db } from "@/server/db";
import { notBlocked } from "./groups";
import { followedPostTimes, postsById } from "./posts";
import { HIGHLIGHT_COLUMNS, highlightOf, logOf, shelfOf, shelfRows } from "./snapshot";
import { channelPostTimes, threadsById } from "./threads";

/**
 * Activity › Following (D-093): one list in time order, a page at a time. First the ids of the page, picked
 * across all kinds by one query; then each kind's rows, with the names and books their cards show.
 */

type Kind = ActivityItem["kind"];
const EMPTY: ActivityPage = { items: [], people: [], books: [], next: null };

/** "<ms>_<id>" of the last item before the page. */
function cursorOf(x: string | null): { at: Date; id: string } | null {
  const [ms, id] = (x ?? "").split("_");
  const n = Number(ms);
  return ms && id && UUID_RE.test(id) && Number.isFinite(n) && n > 0 && n < 4e12 ? { at: new Date(n), id } : null;
}

export async function activityPage(viewer: string | null, before: string | null, limit: number): Promise<ActivityPage> {
  if (!viewer) return EMPTY;
  const n = Math.min(ACTIVITY_MAX, Math.max(1, Math.trunc(limit) || ACTIVITY_PAGE));
  const from = cursorOf(before);

  // Times are cut to the millisecond, as the cursor has them: otherwise an item could come twice or never.
  const part = (kind: Kind, rows: RawBuilder<unknown>) => sql`
    (SELECT ${sql.lit(kind)} AS kind, x.id, date_trunc('milliseconds', x.at) AS at FROM (${rows}) x
     ${from ? sql`WHERE (date_trunc('milliseconds', x.at), x.id) < (${from.at}::timestamptz, ${from.id}::uuid)` : sql``}
     ORDER BY 3 DESC, 2 DESC LIMIT ${n + 1})`;
  const parts = [
    // A book finished earlier and noted today belongs to the day it was finished; a review to the day it was written.
    part("log", sql`
      SELECT l.id, CASE WHEN l.review IS NULL THEN least(l.created_at, (l.finished_on + 1)::timestamp AT TIME ZONE 'Asia/Dhaka' - interval '1 second') ELSE l.created_at END AS at
      FROM library.log l JOIN who ON who.id = l.user_id
      WHERE l.deleted_at IS NULL AND l.hidden_at IS NULL AND (l.review IS NOT NULL OR (l.state = 'finished' AND l.finished_on IS NOT NULL))`),
    part("want", sql`
      SELECT a.id, a.created_at AS at FROM social.activity a JOIN who ON who.id = a.actor_id
      JOIN library.entry e ON e.user_id = a.actor_id AND e.work_id = a.work_id AND e.status = 'want'
      WHERE a.verb = 'want' AND a.deleted_at IS NULL`),
    part("highlight", sql`
      SELECT h.id, h.created_at AS at FROM library.highlight h JOIN who ON who.id = h.user_id
      WHERE h.visibility = 'public' AND h.deleted_at IS NULL AND h.hidden_at IS NULL`),
    part("shelf", sql`
      SELECT s.id, s.created_at AS at FROM social.shelf s JOIN who ON who.id = s.owner_id
      WHERE s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL AND EXISTS (SELECT 1 FROM social.shelf_item i WHERE i.shelf_id = s.id)`),
    part("post", followedPostTimes(viewer)),
    part("thread", channelPostTimes(viewer)),
  ];
  const keys = (
    await sql<CardKey>`
      WITH who AS MATERIALIZED (
        SELECT u.id FROM social.follow f JOIN identity.app_user u ON u.id = f.followee_id
        WHERE f.follower_id = ${viewer}::uuid AND f.status = 'accepted' AND u.deleted_at IS NULL AND u.handle IS NOT NULL AND ${notBlocked(viewer, sql`u.id`)})
      SELECT * FROM (${sql.join(parts, sql` UNION ALL `)}) k ORDER BY at DESC, id DESC LIMIT ${n + 1}`.execute(db)
  ).rows;
  const page = keys.slice(0, n);
  const last = page.at(-1);
  return { ...(await cardsOf(viewer, page)), next: keys.length > n && last ? `${last.at.getTime()}_${last.id}` : null };
}

export type CardKey = { kind: Kind; id: string; at: Date };

/** The cards of these items, in this order, with the names and books they show. The caller has checked that the viewer may see them. */
export async function cardsOf(viewer: string | null, page: CardKey[]): Promise<Omit<ActivityPage, "next">> {
  const ids = (k: Kind) => page.filter((x) => x.kind === k).map((x) => x.id);
  /** Nothing of a kind on this page: no query for it. */
  const ask = <T,>(k: Kind, run: (list: string[]) => Promise<T[]>): Promise<T[]> => (ids(k).length ? run(ids(k)) : Promise.resolve([]));

  const [logs, wants, highlights, shelves, posts, threads] = await Promise.all([
    ask("log", (x) => db.selectFrom("library.log").selectAll().where("id", "in", x).execute()),
    ask("want", (x) => db.selectFrom("social.activity").select(["id", "actor_id", "work_id"]).where("id", "in", x).execute()),
    ask("highlight", (x) => db.selectFrom("library.highlight").select(HIGHLIGHT_COLUMNS).where("id", "in", x).execute()),
    ask("shelf", (x) => shelfRows().where("s.id", "in", x).execute()),
    ask("post", (x) => postsById(viewer, x)),
    ask("thread", (x) => threadsById(viewer, x)),
  ]);

  const covers = shelves.map((s) => [...new Set([...(s.cover_work_id ? [s.cover_work_id] : []), ...((s.book_ids as string[] | null) ?? [])])].slice(0, ART_BOOKS));
  const bookIds = [...new Set([...logs.map((l) => l.work_id), ...wants.map((w) => w.work_id!), ...highlights.map((h) => h.work_id), ...covers.flat(), ...threads.flatMap((th) => th.books.map((b) => b.id))])];
  const userIds = [...new Set([...logs.map((l) => l.user_id), ...wants.map((w) => w.actor_id), ...highlights.map((h) => h.user_id), ...shelves.map((s) => s.owner_id)])];
  const [hits, users] = await Promise.all([
    bookIds.length ? getWorkHitsAsAsked(bookIds) : [],
    userIds.length ? db.selectFrom("identity.app_user").select(["id", "handle", "display_name", "is_demo"]).where("id", "in", userIds).execute() : [],
  ]);
  const who = new Map(users.map((u): [string, Who] => [u.id, { handle: u.id === viewer ? "me" : String(u.handle), name: u.display_name ?? String(u.handle), demo: u.is_demo || undefined }]));
  const books = hits.map(bookFromHit);
  const known = new Set(books.map((b) => b.id));

  const now = Date.now();
  const at = new Map(page.map((k) => [k.id, k.at.getTime()]));
  const base = (id: string) => ({ id, at: at.get(id)! });
  // A book the catalog no longer shows has no card.
  const made: ActivityItem[] = [
    ...logs.filter((l) => known.has(l.work_id)).map((l) => ({ ...base(l.id), kind: "log" as const, log: logOf(l, who.get(l.user_id)!.handle, now) })),
    ...wants.filter((w) => known.has(w.work_id!)).map((w) => ({ ...base(w.id), kind: "want" as const, handle: who.get(w.actor_id)!.handle, bookId: w.work_id! })),
    ...highlights.map((h) => ({ ...base(h.id), kind: "highlight" as const, highlight: highlightOf(h, who.get(h.user_id)!.handle) })),
    ...shelves.map((s) => ({ ...base(s.id), kind: "shelf" as const, shelf: shelfOf(s, who.get(s.owner_id)!.handle) })),
    ...posts.map((post) => ({ ...base(post.id), kind: "post" as const, post })),
    ...threads.map((thread) => ({ ...base(thread.id), kind: "thread" as const, thread })),
  ];
  const byId = new Map(made.map((i) => [i.id, i]));

  return {
    items: page.flatMap((k) => byId.get(k.id) ?? []),
    people: [...who.values()],
    books,
  };
}
