import "server-only";
import { type RawBuilder, sql } from "kysely";
import { ART_BOOKS } from "@/components/shelf/cover-art";
import { type ActivityItem, type ActivityPage, type Who } from "@/lib/activity";
import { capsOf } from "@/lib/book-types";
import { bookFromHit } from "@/lib/catalog-book";
import { getWorkHitsAsAsked } from "@/server/catalog/db";
import { db } from "@/server/db";
import { notBlocked } from "./groups";
import { isShared } from "./kept-private";
import { type Newest, type Placed, cut, micros, ms, pageSize, readCursor } from "./paging";
import { whoByIds } from "./people";
import { followedPostTimes, postsById } from "./posts";
import { HIGHLIGHT_COLUMNS, highlightOf, logOf, shelfOf, shelfRows } from "./cards";
import { channelPostTimes, threadsById } from "./threads";

/**
 * Activity › Following (D-093): one list in time order, a page at a time. First the ids of the page, picked
 * across all kinds by one query; then each kind's rows, with the names and books their cards show.
 */

type Kind = ActivityItem["kind"];
const EMPTY: ActivityPage = { items: [], people: [], books: [], next: null };

/**
 * Fan-out on read (docs/app/database.md): each person, page and channel I follow gives their newest `n + 1` of each kind, straight from an
 * index in that order (LATERAL … LIMIT), and the newest of those are the page. The cost follows how many people I
 * follow, not how much they or everyone else wrote.
 */
export async function activityPage(viewer: string | null, before: string | null, limit: number): Promise<ActivityPage> {
  if (!viewer) return EMPTY;
  const n = pageSize(limit);
  const from = readCursor(before);
  /** The newest rows of one source, after the cursor. */
  const newest: Newest = (at, id) =>
    sql`${from ? sql`AND (${at}, ${id}) < (${from.at}, ${from.id}::uuid)` : sql``} ORDER BY ${at} DESC, ${id} DESC LIMIT ${n + 1}`;
  const part = (kind: Kind, rows: RawBuilder<unknown>) => sql`(SELECT ${sql.lit(kind)} AS kind, x.id, x.at FROM (${rows}) x WHERE true ${newest(sql`x.at`, sql`x.id`)})`;
  const each = (kind: Kind, rows: RawBuilder<unknown>) => part(kind, sql`SELECT y.id, y.at FROM who CROSS JOIN LATERAL (${rows}) y`);
  const parts = [
    // The day a log belongs to is worked out when it is saved (library.log.feed_at, 0026_reader_lists.sql).
    each("log", sql`
      SELECT l.id, l.feed_at AS at FROM library.log l
      WHERE l.user_id = who.id AND l.feed_at IS NOT NULL AND l.deleted_at IS NULL AND l.hidden_at IS NULL ${newest(sql`l.feed_at`, sql`l.id`)}`),
    each("want", sql`
      SELECT a.id, a.created_at AS at FROM social.activity a
      WHERE a.actor_id = who.id AND a.verb = 'want' AND a.deleted_at IS NULL
        AND EXISTS (SELECT 1 FROM library.entry e WHERE e.user_id = a.actor_id AND e.work_id = a.work_id AND e.status = 'want') ${newest(sql`a.created_at`, sql`a.id`)}`),
    each("highlight", sql`
      SELECT h.id, h.created_at AS at FROM library.highlight h
      WHERE h.user_id = who.id AND h.visibility = 'public' AND h.deleted_at IS NULL AND h.hidden_at IS NULL ${newest(sql`h.created_at`, sql`h.id`)}`),
    each("shelf", sql`
      SELECT s.id, s.created_at AS at FROM social.shelf s
      WHERE s.owner_id = who.id AND s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL
        AND EXISTS (SELECT 1 FROM social.shelf_item i WHERE i.shelf_id = s.id AND ${isShared(sql`i.work_id`)}) ${newest(sql`s.created_at`, sql`s.id`)}`),
    part("post", followedPostTimes(viewer, newest)),
    part("thread", channelPostTimes(viewer, newest)),
  ];
  const { rows } = await sql<{ kind: Kind } & Placed>`
    WITH who AS MATERIALIZED (
      SELECT u.id FROM social.follow f JOIN identity.app_user u ON u.id = f.followee_id
      WHERE f.follower_id = ${viewer}::uuid AND f.status = 'accepted' AND u.deleted_at IS NULL AND u.handle IS NOT NULL AND ${notBlocked(viewer, sql`u.id`)})
    SELECT k.kind, k.id, ${micros(sql`k.at`)} AS us FROM (${sql.join(parts, sql` UNION ALL `)}) k ORDER BY k.at DESC, k.id DESC LIMIT ${n + 1}`.execute(db);
  const { page, next } = cut(rows, n);
  return { ...(await cardsOf(viewer, page.map((r) => ({ kind: r.kind, id: r.id, at: ms(r.us) })))), next };
}

/** at: ms. */
export type CardKey = { kind: Kind; id: string; at: number };

/** The cards of these items, in this order, with the names and books they show. The caller has checked that the viewer may see them.
 * reviews: a list of reviews only, where a finished book without one has no place.
 * shelfBooks false: a list of shelves, whose covers ask for their own books when they are nearly on screen (shelf-cover.tsx). */
export async function cardsOf(viewer: string | null, page: CardKey[], { shelfBooks = true, reviews = false } = {}): Promise<Omit<ActivityPage, "next" | "total">> {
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

  const covers = !shelfBooks ? [] : shelves.map((s) => [...new Set([...(s.cover_work_id ? [s.cover_work_id] : []), ...((s.book_ids as string[] | null) ?? [])])].slice(0, ART_BOOKS));
  const bookIds = [...new Set([...logs.map((l) => l.work_id), ...wants.map((w) => w.work_id!), ...highlights.map((h) => h.work_id), ...covers.flat(), ...threads.flatMap((th) => th.books.map((b) => b.id))])];
  const userIds = [...new Set([...logs.map((l) => l.user_id), ...wants.map((w) => w.actor_id), ...highlights.map((h) => h.user_id), ...shelves.map((s) => s.owner_id)])];
  const [hits, users] = await Promise.all([
    bookIds.length ? getWorkHitsAsAsked(bookIds) : [],
    userIds.length ? whoByIds(userIds) : [],
  ]);
  const who = new Map(users.map((u): [string, Who] => [u.id, { ...u.who, handle: u.id === viewer ? "me" : u.who.handle }]));
  const books = hits.map(bookFromHit);
  const caps = new Map(books.map((b) => [b.id, capsOf(b.type)]));

  const now = Date.now();
  const at = new Map(page.map((k) => [k.id, k.at]));
  const base = (id: string) => ({ id, at: at.get(id)! });
  // Every list of readers' reviews, finished books and highlights comes through here, so what a book's type keeps
  // private or doesn't take (D-121) is left out here. Its own reader still sees it.
  /** A log as others may see it: none for a book the catalog no longer shows, or one read in private. */
  const readable = (l: (typeof logs)[number]) => {
    const c = caps.get(l.work_id);
    if (!c || (!c.shared && l.user_id !== viewer)) return [];
    const review = c.review ? l.review : null;
    // An old review of a book that takes none leaves the finished date, when there is one.
    if (reviews && !review) return [];
    if (l.review && !review && !(l.state === "finished" && l.finished_on)) return [];
    return [{ ...l, review, rating: c.rate ? l.rating : null, has_spoiler: l.has_spoiler && !!review, video_id: review ? l.video_id : null }];
  };
  const made: ActivityItem[] = [
    ...logs.flatMap(readable).map((l) => ({ ...base(l.id), kind: "log" as const, log: logOf(l, who.get(l.user_id)!.handle, now) })),
    ...wants.filter((w) => caps.get(w.work_id!)?.shared).map((w) => ({ ...base(w.id), kind: "want" as const, handle: who.get(w.actor_id)!.handle, bookId: w.work_id! })),
    ...highlights.filter((h) => caps.has(h.work_id) && (h.user_id === viewer || caps.get(h.work_id)!.highlight)).map((h) => ({ ...base(h.id), kind: "highlight" as const, highlight: highlightOf(h, who.get(h.user_id)!.handle) })),
    ...shelves.map((s) => ({ ...base(s.id), kind: "shelf" as const, shelf: shelfOf(s, who.get(s.owner_id)!.handle) })),
    ...posts.map((post) => ({ ...base(post.id), kind: "post" as const, post })),
    ...threads.map((thread) => ({ ...base(thread.id), kind: "thread" as const, thread })),
  ];
  const byId = new Map(made.map((i) => [i.id, i]));
  // A book whose only card was left out goes with it: its name in the answer would say who read it.
  const used = new Set([
    ...made.flatMap((i) => (i.kind === "log" ? i.log.bookId : i.kind === "want" ? i.bookId : i.kind === "highlight" ? i.highlight.bookId : [])),
    ...covers.flat(),
    ...threads.flatMap((th) => th.books.map((b) => b.id)),
  ]);

  return {
    items: page.flatMap((k) => byId.get(k.id) ?? []),
    people: [...who.values()],
    books: books.filter((b) => used.has(b.id)),
  };
}
