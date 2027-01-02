import { shownTitle } from "@/server/catalog/shown";
import "server-only";
import { type RawBuilder, type Transaction, sql } from "kysely";
import { type BookRef, type Thread, type ThreadList, type ThreadPage, runs } from "@/lib/groups";
import { GROUP_PINS, RATE, THREAD_BODY_MAX, THREAD_BOOKS_MAX, THREAD_TITLE_MAX, fits } from "@/lib/limits";
import { UUID_RE } from "@/lib/reader-data";
import { limited } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { groupFor, mayTalk, notBlocked, pictureUrl, slugOf, workId } from "./groups";
import { isShared } from "./kept-private";
import { ReaderError, canonicalWork } from "./library";
import { oneAtATime } from "./lock";
import type { Newest } from "./paging";
import { type PollRow, endThreadPoll, pollColumn, pollOf, putPoll, shapePoll } from "./polls";
import { mayAddVideo, videoIdOf } from "./video";

/**
 * Threads of a group and posts of a channel (D-083): the same row, shown differently. Comments, hearts
 * and reports go through talk-on.ts, which asks the small functions at the end.
 */

const PAGE = 20;
/** Lists carry the opening only; the thread's own page has all of it. */
const OPENING = 280;

type Row = {
  id: string; group_id: string; author_id: string | null; title: string; body: string | null; has_spoiler: boolean; pinned_at: Date | null; hidden_at: Date | null;
  heart_count: number; comment_count: number; created_at: Date; last_active_at: Date; video_id: string | null;
  gname: string; who_posts: string; is_private: boolean; picture_key: string | null; picture_version: number;
  handle: string | null; name: string | null; is_demo: boolean | null; books: BookRef[] | null;
  shelf_id: string | null; shelf: string | null; log_id: string | null; review: string | null; rating: number | null;
  hearted: boolean; part_id: string | null; n: number | null; label: string | null; done: boolean; poll: PollRow | null;
};

const select = (viewer: string | null, where: RawBuilder<unknown>, order: RawBuilder<unknown>, limit: number, { full = false, skip = 0 } = {}) =>
  sql<Row>`
    SELECT t.id, t.group_id, t.author_id, t.title, ${full ? sql`t.body` : sql`left(t.body, ${OPENING}::int)`} AS body, t.has_spoiler, t.pinned_at, t.hidden_at,
           t.heart_count, t.comment_count, t.created_at, t.last_active_at, t.video_id, t.part_id,
           g.name AS gname, g.who_posts, g.is_private, g.picture_key, g.picture_version,
           u.handle::text AS handle, coalesce(u.display_name, u.handle::text) AS name, u.is_demo,
           (SELECT json_agg(json_build_object('id', w.id, 'slug', ${slugOf(sql`w.id`)}, 'title', ${shownTitle}) ORDER BY tb.pos)
              FROM community.thread_book tb JOIN catalog.work w ON w.id = tb.work_id WHERE tb.thread_id = t.id AND ${isShared(sql`w.id`)}) AS books,
           s.id AS shelf_id, s.name AS shelf, l.id AS log_id, left(l.review, 600) AS review, l.rating,
           EXISTS (SELECT 1 FROM community.thread_heart h WHERE h.thread_id = t.id AND h.user_id = ${viewer}::uuid) AS hearted,
           ${pollColumn(viewer, sql`pl.thread_id = t.id`)} AS poll,
           p.n, p.label, EXISTS (SELECT 1 FROM community.group_part_done d WHERE d.part_id = t.part_id AND d.user_id = ${viewer}::uuid) AS done
    FROM community.thread t JOIN community.reading_group g ON g.id = t.group_id
    LEFT JOIN identity.app_user u ON u.id = t.author_id AND u.deleted_at IS NULL
    LEFT JOIN social.shelf s ON s.id = t.shelf_id AND s.deleted_at IS NULL AND s.hidden_at IS NULL AND s.is_public AND social.can_view(${viewer}::uuid, s.owner_id)
    LEFT JOIN library.log l ON l.id = t.log_id AND l.deleted_at IS NULL AND l.hidden_at IS NULL AND social.can_view(${viewer}::uuid, l.user_id)
    LEFT JOIN community.group_read_part p ON p.id = t.part_id
    WHERE t.deleted_at IS NULL AND (t.author_id IS NULL OR ${notBlocked(viewer, sql`t.author_id`)}) AND ${where}
    ORDER BY ${order} LIMIT ${limit} OFFSET ${skip}`.execute(db).then((r) => r.rows);

const shape = (r: Row, viewer: string | null): Thread => ({
  id: r.id,
  group: { id: r.group_id, name: r.gname, channel: r.who_posts === "mods", private: r.is_private, picture: pictureUrl({ id: r.group_id, picture_key: r.picture_key, picture_version: r.picture_version }) },
  title: r.title,
  body: r.body ?? undefined,
  by: r.handle ? { handle: r.handle, name: r.name!, demo: r.is_demo || undefined } : undefined,
  mine: r.author_id !== null && r.author_id === viewer,
  books: r.books ?? [],
  shelf: r.shelf_id ? { id: r.shelf_id, name: r.shelf! } : undefined,
  review: r.log_id && r.review ? { id: r.log_id, text: r.review, rating: r.rating ? r.rating / 2 : undefined } : undefined,
  videoId: r.video_id ?? undefined,
  poll: r.poll ? shapePoll(r.poll) : undefined,
  spoiler: r.has_spoiler,
  pinned: Boolean(r.pinned_at),
  hidden: Boolean(r.hidden_at) || undefined,
  hearts: r.heart_count,
  hearted: r.hearted,
  comments: r.comment_count,
  created: r.created_at.getTime(),
  active: r.last_active_at.getTime(),
  part: r.part_id ? { id: r.part_id, n: r.n!, label: r.label!, done: r.done } : undefined,
});

const paged = (rows: Row[], viewer: string | null, limit: number): ThreadList => ({ threads: rows.slice(0, limit).map((r) => shape(r, viewer)), more: rows.length > limit });

/** By latest reply; a channel's posts by date. Pinned first. Weekly threads sit in the reading card until the book is finished. */
export async function groupThreads(viewer: string | null, groupId: string, page: number): Promise<ThreadList> {
  const g = await groupFor(viewer, groupId);
  if (!g.open) throw new ReaderError(403, "Members only.");
  const skip = Math.min(Math.max(0, Math.trunc(page) || 0), 500) * PAGE;
  const rows = await select(
    viewer,
    sql`t.group_id = ${groupId} AND (t.hidden_at IS NULL OR t.author_id = ${viewer}::uuid OR ${runs(g.me)})
      AND (t.part_id IS NULL OR (t.comment_count > 0 AND EXISTS (SELECT 1 FROM community.group_read gr WHERE gr.id = p.read_id AND gr.finished_at IS NOT NULL)))`,
    sql`t.pinned_at DESC NULLS LAST, ${g.who_posts === "mods" ? sql`t.created_at` : sql`t.last_active_at`} DESC, t.id`,
    PAGE + 1,
    { skip },
  );
  return paged(rows, viewer, PAGE);
}

/** Threads anyone may read, outside their group's page. */
const PUBLIC = sql`NOT g.is_private AND g.closed_at IS NULL AND g.hidden_at IS NULL AND t.hidden_at IS NULL AND t.part_id IS NULL`;

/** For Activity (feed.ts): id and time of others' posts in the channels I follow, `newest` of each, and the posts themselves. */
export const channelPostTimes = (viewer: string, newest: Newest) => sql`
  SELECT y.id, y.at FROM community.group_member m JOIN community.reading_group g ON g.id = m.group_id AND g.who_posts = 'mods'
  CROSS JOIN LATERAL (
    SELECT t.id, t.created_at AS at FROM community.thread t
    WHERE t.group_id = g.id AND t.deleted_at IS NULL AND ${PUBLIC} AND t.author_id IS DISTINCT FROM ${viewer}::uuid
      AND (t.author_id IS NULL OR ${notBlocked(viewer, sql`t.author_id`)}) ${newest(sql`t.created_at`, sql`t.id`)}) y
  WHERE m.user_id = ${viewer}::uuid AND m.status = 'active'`;
export const threadsById = async (viewer: string | null, ids: string[]) => (await select(viewer, sql`t.id = ANY(${ids}::uuid[])`, sql`t.id`, ids.length)).map((r) => shape(r, viewer));

/** Lively now across discussion groups. */
export async function threadsAcross(viewer: string | null): Promise<ThreadList> {
  return paged(await select(viewer, sql`${PUBLIC} AND g.who_posts = 'members' AND t.comment_count > 0 AND t.last_active_at > now() - interval '30 days'`, sql`t.last_active_at DESC`, 6), viewer, 6);
}

export async function threadPage(viewer: string | null, id: string): Promise<ThreadPage> {
  const r = UUID_RE.test(id) ? (await select(viewer, sql`t.id = ${id}`, sql`t.id`, 1, { full: true }))[0] : undefined;
  if (!r) throw new ReaderError(404, "Thread not found.");
  const g = await groupFor(viewer, r.group_id);
  if (!g.open || (r.hidden_at && r.author_id !== viewer && !runs(g.me))) throw new ReaderError(404, "Thread not found.");
  const f = viewer ? await db.selectFrom("community.thread_follow").select("thread_id").where("thread_id", "=", id).where("user_id", "=", viewer).executeTakeFirst() : undefined;
  return { ...shape(r, viewer), following: Boolean(f), me: g.me, readOnly: g.readOnly };
}

const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
function words(b: Record<string, unknown>) {
  const title = text(b.title);
  const body = text(b.body);
  if (!fits(title, THREAD_TITLE_MAX, 1)) throw new ReaderError(400, `Title: 1 to ${THREAD_TITLE_MAX} characters.`);
  if (!fits(body, THREAD_BODY_MAX)) throw new ReaderError(400, `At most ${THREAD_BODY_MAX} characters.`);
  return { title, body: body || null, has_spoiler: b.spoiler === true };
}

/** The books a thread names, merged ids followed, each once. */
async function booksOf(x: unknown, had: string[] = []): Promise<string[]> {
  const asked = Array.isArray(x) ? x : [];
  if (asked.length > THREAD_BOOKS_MAX) throw new ReaderError(400, `At most ${THREAD_BOOKS_MAX} books. For more, share a shelf.`);
  return [...new Set(await Promise.all(asked.map((id) => workId(id, had))))];
}
export async function putBooks(trx: Transaction<DB>, threadId: string, books: string[]) {
  if (books.length) await trx.insertInto("community.thread_book").values(books.map((work_id, i) => ({ thread_id: threadId, work_id, pos: i + 1 }))).execute();
}

/** What a new thread says, checked. Books and a video are optional; a channel post can also share the writer's own public shelf or review. */
export async function newThread(userId: string, id: unknown, channel: boolean, b: Record<string, unknown>) {
  if (typeof id !== "string" || !UUID_RE.test(id)) throw new ReaderError(400, "Thread id must be a UUID.");
  const said = words(b);
  const books = await booksOf(b.bookIds);
  let shelf: string | null = null;
  let log: string | null = null;
  if (channel && b.shelfId) {
    const s = UUID_RE.test(String(b.shelfId))
      ? await db.selectFrom("social.shelf").select("id").where("id", "=", String(b.shelfId)).where("owner_id", "=", userId).where("is_public", "=", true).where("deleted_at", "is", null).where("hidden_at", "is", null).executeTakeFirst()
      : undefined;
    if (!s) throw new ReaderError(400, "Choose one of your public shelves.");
    shelf = s.id;
  }
  if (channel && b.logId) {
    const l = UUID_RE.test(String(b.logId))
      ? await db.selectFrom("library.log").select(["id", "work_id"]).where("id", "=", String(b.logId)).where("user_id", "=", userId).where("review", "is not", null).where("deleted_at", "is", null).where("hidden_at", "is", null).executeTakeFirst()
      : undefined;
    // An old review of a book that no longer takes any is shown to nobody else.
    if (!l || !(await canonicalWork(l.work_id))?.caps.review) throw new ReaderError(400, "Choose one of your reviews.");
    log = l.id;
    if (!books.includes(l.work_id) && books.length < THREAD_BOOKS_MAX) books.unshift(l.work_id);
  }
  const video = videoIdOf(b.videoId);
  if (video) await mayAddVideo(userId);
  return { row: { id, author_id: userId, ...said, shelf_id: shelf, log_id: log, video_id: video }, books };
}

/** Write in a group I am in. The id is the client's, so a retry is one thread. */
export async function addThread(userId: string, id: string, b: Record<string, unknown>) {
  const g = await groupFor(userId, b.groupId);
  const no = mayTalk(g);
  if (no) throw new ReaderError(403, no);
  const channel = g.who_posts === "mods";
  if (channel && !runs(g.me)) throw new ReaderError(403, "Only the owner and moderators post here.");
  const { row, books } = await newThread(userId, id, channel, b);
  const poll = pollOf(b.poll);
  if (await limited(`thread:${userId}`, RATE.newThreads)) throw new ReaderError(429, "Too many new threads. Try later.");
  await db.transaction().execute(async (trx) => {
    const added = await trx.insertInto("community.thread").values({ ...row, group_id: g.id }).onConflict((oc) => oc.column("id").doNothing()).returning("id").executeTakeFirst();
    if (!added) return;
    await putBooks(trx, id, books);
    if (poll) await putPoll(trx, { threadId: id, userId, ...poll });
    await trx.updateTable("community.reading_group").set({ last_active_at: new Date() }).where("id", "=", g.id).execute();
  });
}

const rowOf = async (id: string) => {
  const t = UUID_RE.test(id)
    ? await db.selectFrom("community.thread").select(["id", "group_id", "author_id", "part_id"]).where("id", "=", id).where("deleted_at", "is", null).executeTakeFirst()
    : undefined;
  if (!t) throw new ReaderError(404, "Thread not found.");
  return t;
};

/** Change my own words, pin (owner and moderators), end its poll or follow a thread: what the body carries. A poll's options never change. */
export async function changeThread(userId: string, id: string, b: Record<string, unknown>) {
  const t = await rowOf(id);
  const g = await groupFor(userId, t.group_id);
  if (!g.open) throw new ReaderError(404, "Thread not found.");
  if (typeof b.follow === "boolean") {
    if (b.follow) await db.insertInto("community.thread_follow").values({ thread_id: id, user_id: userId }).onConflict((oc) => oc.doNothing()).execute();
    else await db.deleteFrom("community.thread_follow").where("thread_id", "=", id).where("user_id", "=", userId).execute();
    return;
  }
  if (typeof b.pin === "boolean") {
    if (!runs(g.me)) throw new ReaderError(403, "Only the owner and moderators can.");
    if (t.part_id) throw new ReaderError(400, "Weekly threads are already on top.");
    const pin = b.pin;
    await db.transaction().execute(async (trx) => {
      if (pin) {
        await oneAtATime(trx, `group-pins:${g.id}`);
        const n = await trx.selectFrom("community.thread").select((eb) => eb.fn.countAll<number>().as("n")).where("group_id", "=", g.id).where("pinned_at", "is not", null).where("deleted_at", "is", null).where("id", "<>", id).executeTakeFirst();
        if (Number(n?.n ?? 0) >= GROUP_PINS) throw new ReaderError(409, `At most ${GROUP_PINS} pinned. Unpin one first.`);
      }
      await trx.updateTable("community.thread").set({ pinned_at: pin ? new Date() : null }).where("id", "=", id).execute();
    });
    return;
  }
  if (b.endPoll === true) {
    if (t.author_id !== userId && !runs(g.me)) throw new ReaderError(403, "Only its writer or a moderator can.");
    return endThreadPoll(id);
  }
  if (t.author_id !== userId || t.part_id) throw new ReaderError(403, "Only its writer can change it.");
  const no = mayTalk(g);
  if (no) throw new ReaderError(403, no);
  const said = words(b);
  const had = await db.selectFrom("community.thread_book").select("work_id").where("thread_id", "=", id).execute();
  const books = await booksOf(b.bookIds, had.map((h) => h.work_id));
  await db.transaction().execute(async (trx) => {
    await trx.updateTable("community.thread").set(said).where("id", "=", id).execute();
    await trx.deleteFrom("community.thread_book").where("thread_id", "=", id).execute();
    await putBooks(trx, id, books);
  });
}

/** The writer, or the group's owner and moderators. */
export async function removeThread(userId: string, id: string) {
  const t = await rowOf(id);
  const g = await groupFor(userId, t.group_id);
  if (t.part_id) throw new ReaderError(400, "It belongs to the book you are reading together.");
  if (t.author_id !== userId && !runs(g.me)) throw new ReaderError(403, "Only its writer or a moderator can.");
  await db.updateTable("community.thread").set({ deleted_at: new Date(), pinned_at: null }).where("id", "=", id).execute();
}

// ── for talk-on.ts ───────────────────────────────────────────────────────

/** `ownerId` is empty when the writer's account is gone. */
export async function findThread(viewer: string | null, id: string): Promise<{ ownerId: string; groupId: string } | undefined> {
  const t = await db.selectFrom("community.thread").select(["author_id", "group_id", "hidden_at"]).where("id", "=", id).where("deleted_at", "is", null).executeTakeFirst();
  const g = t && (await groupFor(viewer, t.group_id).catch(() => null));
  if (!t || !g?.open || (t.hidden_at && t.author_id !== viewer && !runs(g.me))) return;
  if (viewer && t.author_id) {
    const { rows } = await sql<{ ok: boolean }>`SELECT ${notBlocked(viewer, sql`${t.author_id}::uuid`)} AS ok`.execute(db);
    if (!rows[0].ok) return;
  }
  return { ownerId: t.author_id ?? "", groupId: t.group_id };
}

export async function refusesTalk(userId: string, id: string) {
  return mayTalk(await groupFor(userId, (await rowOf(id)).group_id));
}
export async function runsGroup(userId: string, groupId: string) {
  if (!userId) return false;
  const m = await db.selectFrom("community.group_member").select("role").where("group_id", "=", groupId).where("user_id", "=", userId).executeTakeFirst();
  return m?.role === "owner" || m?.role === "mod";
}
export async function moderatesThread(userId: string, id: string) {
  return runsGroup(userId, (await rowOf(id)).group_id);
}
/** Followers who can still read it (a private group's former members can't). */
export async function threadFollowers(id: string) {
  const { rows } = await sql<{ user_id: string }>`
    SELECT f.user_id FROM community.thread_follow f JOIN community.thread t ON t.id = f.thread_id JOIN community.reading_group g ON g.id = t.group_id
    LEFT JOIN community.group_member m ON m.group_id = g.id AND m.user_id = f.user_id
    WHERE f.thread_id = ${id} AND ((NOT g.is_private AND m.status IS DISTINCT FROM 'banned') OR m.status = 'active') LIMIT 1000`.execute(db);
  return rows.map((r) => r.user_id);
}
export async function heartThread(userId: string, id: string, on: boolean) {
  if (on) await db.insertInto("community.thread_heart").values({ user_id: userId, thread_id: id }).onConflict((oc) => oc.doNothing()).execute();
  else await db.deleteFrom("community.thread_heart").where("user_id", "=", userId).where("thread_id", "=", id).execute();
  const n = await db.selectFrom("community.thread").select("heart_count").where("id", "=", id).executeTakeFirst();
  return n?.heart_count ?? 0;
}
