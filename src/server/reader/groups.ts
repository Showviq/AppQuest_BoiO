import { shownTitle } from "@/server/catalog/shown";
import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { type RawBuilder, type Transaction, sql } from "kysely";
import { type BookReading, type BookRef, type GroupBooks, type GroupCard, type GroupDesk, type GroupList, type GroupMember, type GroupPage, type GroupPeople, type GroupRead, type GroupReport, type GroupRole, type MyPlace, isIn, runs } from "@/lib/groups";
import {
  GROUP_ABOUT_MAX, GROUP_MUTE_DAYS, GROUP_NAME_MAX, GROUP_NAME_MIN, GROUP_QUIET_DAYS, GROUP_SUGGESTIONS_MAX, PICTURE_MAX_BYTES, PICTURE_PX, RATE, READ_PART_MAX, fits,
} from "@/lib/limits";
import { UUID_RE } from "@/lib/reader-data";
import { limited } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { isShared } from "./kept-private";
import { ReaderError, canonicalWork } from "./library";
import { oneAtATime } from "./lock";
import { readingTheSame, similarTaste } from "./match";
import { cleanPicture } from "@/server/picture";
import type { PhotoType } from "./shelves";
import { settledAccount } from "./video";
import { newThread, putBooks } from "./threads";

/**
 * Groups and channels (D-083). Who may do what:
 * - owner: edit, appoint moderators, hand over, close; moderators: requests, reports, pins, members, readings;
 * - members: write (groups only), reply, suggest and vote; visitors: read public groups.
 * Threads are in threads.ts, which asks `groupFor` and `mayTalk` here.
 */

const uuid = (x: unknown): x is string => typeof x === "string" && UUID_RE.test(x);
export const slugOf = (id: RawBuilder<unknown>) =>
  sql<string | null>`(SELECT s.slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = ${id} AND s.is_primary LIMIT 1)`;
export const notBlocked = (viewer: string | null, other: RawBuilder<unknown>) =>
  sql`(${viewer}::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM social.block b
        WHERE (b.blocker_id = ${other} AND b.blocked_id = ${viewer}::uuid) OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = ${other})))`;

/**
 * Who may start one: anyone in development. On the live site invited accounts (app_user.may_host), and once
 * BOIO_GROUPS_OPEN=1 every account that is no longer new may start a discussion group. Channels stay by invitation.
 */
async function mayHost(userId: string) {
  const u = await db.selectFrom("identity.app_user").select("may_host").where("id", "=", userId).executeTakeFirst();
  if (u?.may_host || process.env.NODE_ENV === "development") return { group: true, channel: true };
  return { group: process.env.BOIO_GROUPS_OPEN?.trim() === "1" && (await settledAccount(userId)), channel: false };
}

type Row = {
  id: string; name: string; about: string | null; who_posts: string; is_private: boolean; picture_key: string | null; picture_version: number;
  member_count: number; closed_at: Date | null; hidden_at: Date | null; role: GroupRole | null; status: string | null; muted_until: Date | null;
  owner_handle: string | null; owner_name: string | null; owner_demo: boolean | null; book_id: string | null;
};
export const pictureUrl = (g: { id: string; picture_key: string | null; picture_version: number }) => (g.picture_key ? `/api/groups/${g.id}/picture?v=${g.picture_version}` : undefined);
const place = (r: Pick<Row, "role" | "status">): MyPlace => (!r.status ? "none" : r.status === "active" ? r.role! : (r.status as "pending" | "banned"));

const select = (viewer: string | null, where: RawBuilder<unknown>, order: RawBuilder<unknown>, limit: number) =>
  sql<Row>`
    SELECT g.id, g.name, g.about, g.who_posts, g.is_private, g.picture_key, g.picture_version, g.member_count, g.closed_at, g.hidden_at,
           m.role, m.status, m.muted_until, o.handle::text AS owner_handle, coalesce(o.display_name, o.handle::text) AS owner_name, o.is_demo AS owner_demo,
           (SELECT r.work_id FROM community.group_read r WHERE r.group_id = g.id AND r.finished_at IS NULL) AS book_id
    FROM community.reading_group g
    LEFT JOIN community.group_member m ON m.group_id = g.id AND m.user_id = ${viewer}::uuid
    LEFT JOIN community.group_member om ON om.group_id = g.id AND om.role = 'owner'
    LEFT JOIN identity.app_user o ON o.id = om.user_id
    WHERE ${where} ORDER BY ${order} LIMIT ${limit}`.execute(db).then((r) => r.rows);

const card = (r: Row): GroupCard => ({
  id: r.id,
  name: r.name,
  about: r.about ?? undefined,
  channel: r.who_posts === "mods",
  private: r.is_private,
  picture: pictureUrl(r),
  members: r.member_count,
  me: place(r),
  demo: r.owner_demo || undefined,
  // A private group's book is its own business.
  bookId: r.is_private && !isIn(place(r)) ? undefined : (r.book_id ?? undefined),
});

/** My groups, then the ones to find: any kind by name, or the lively ones. */
export async function listGroups(viewer: string | null, q: string, kind: string | null): Promise<GroupList> {
  const term = q.trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
  const [mine, others, may] = await Promise.all([
    viewer ? select(viewer, sql`m.status IN ('active', 'pending') AND g.closed_at IS NULL`, sql`g.last_active_at DESC`, 100) : [],
    select(
      viewer,
      sql`g.closed_at IS NULL AND g.hidden_at IS NULL AND m.status IS NULL
        AND ${term ? sql`(g.name ILIKE ${`%${term}%`} OR g.about ILIKE ${`%${term}%`})` : sql`g.last_active_at > now() - make_interval(days => ${GROUP_QUIET_DAYS}::int)`}
        AND ${kind === "channel" ? sql`g.who_posts = 'mods'` : kind === "group" ? sql`g.who_posts = 'members'` : sql`true`}
        AND ${notBlocked(viewer, sql`om.user_id`)}`,
      sql`g.member_count DESC, g.last_active_at DESC`,
      40,
    ),
    viewer ? mayHost(viewer) : { group: false, channel: false },
  ]);
  return { mine: mine.map(card), others: others.map(card), canGroup: may.group, canChannel: may.channel };
}

export type GroupFor = Row & { me: MyPlace; open: boolean; readOnly: boolean };
/** A group as `viewer` finds it; 404 when it does not exist for them. */
export async function groupFor(viewer: string | null, id: unknown): Promise<GroupFor> {
  const r = uuid(id) ? (await select(viewer, sql`g.id = ${id}`, sql`g.id`, 1))[0] : undefined;
  if (!r || (r.hidden_at && !runs(place(r)))) throw new ReaderError(404, "Group not found.");
  const me = place(r);
  return { ...r, me, open: isIn(me) || !r.is_private, readOnly: Boolean(r.closed_at) || !r.owner_handle };
}

const manage = async (userId: string, id: unknown, only: "owner" | "mods" = "mods") => {
  const g = await groupFor(userId, id);
  if (only === "owner" ? g.me !== "owner" : !runs(g.me)) throw new ReaderError(403, only === "owner" ? "Only the owner can." : "Only the owner and moderators can.");
  if (g.closed_at) throw new ReaderError(409, "This group is closed.");
  return g;
};

/** Why this reader can't write or reply here now, or null. */
export function mayTalk(g: GroupFor): string | null {
  if (g.readOnly) return "This group is closed to new posts.";
  if (g.me === "banned") return "You can't post here.";
  if (!isIn(g.me)) return g.who_posts === "mods" ? "Follow the channel to reply." : "Join the group to reply.";
  if (g.muted_until && g.muted_until.getTime() > Date.now()) return "You are muted here for now.";
  return null;
}

async function readingOf(viewer: string | null, groupId: string): Promise<GroupRead | undefined> {
  const { rows } = await sql<{ id: string; work_id: string; title: string | null; slug: string | null; starts: string; part: string; n: number; label: string; due: string; done: boolean; done_by: number; thread_id: string; comments: number }>`
    SELECT r.id, r.work_id, ${shownTitle} AS title, ${slugOf(sql`r.work_id`)} AS slug, to_char(r.starts_on, 'YYYY-MM-DD') AS starts,
           p.id AS part, p.n, p.label, to_char(p.due_on, 'YYYY-MM-DD') AS due,
           EXISTS (SELECT 1 FROM community.group_part_done d WHERE d.part_id = p.id AND d.user_id = ${viewer}::uuid) AS done,
           (SELECT count(*)::int FROM community.group_part_done d WHERE d.part_id = p.id) AS done_by,
           t.id AS thread_id, t.comment_count AS comments
    FROM community.group_read r JOIN community.group_read_part p ON p.read_id = r.id JOIN community.thread t ON t.part_id = p.id
    LEFT JOIN catalog.work w ON w.id = r.work_id
    WHERE r.group_id = ${groupId} AND r.finished_at IS NULL ORDER BY p.n`.execute(db);
  const r = rows[0];
  return r && {
    id: r.id,
    book: { id: r.work_id, slug: r.slug, title: r.title ?? "" },
    starts: r.starts,
    parts: rows.map((p) => ({ id: p.part, n: p.n, label: p.label, due: p.due, done: p.done, doneBy: p.done_by, threadId: p.thread_id, comments: p.comments })),
  };
}

/**
 * Groups reading this book, for its page: public ones until their last part is due, and mine, private too.
 * Mine first, then those easy to join (not started, or in the first week), then the larger ones.
 */
export async function readingOnBook(viewer: string | null, workId: string): Promise<{ readings: BookReading[] }> {
  if (!uuid(workId)) throw new ReaderError(404, "Book not found.");
  const today = sql`(now() AT TIME ZONE 'Asia/Dhaka')::date`;
  const read = (and: RawBuilder<unknown>) => sql`EXISTS (SELECT 1 FROM community.group_read r WHERE r.group_id = g.id AND r.work_id = ${workId} AND r.finished_at IS NULL AND ${and})`;
  const groups = await select(
    viewer,
    sql`${read(sql`true`)} AND g.closed_at IS NULL AND g.hidden_at IS NULL AND om.user_id IS NOT NULL AND m.status IS DISTINCT FROM 'banned'
      AND (coalesce(m.status = 'active', false) OR (NOT g.is_private AND ${notBlocked(viewer, sql`om.user_id`)}
        AND ${read(sql`(SELECT max(p.due_on) FROM community.group_read_part p WHERE p.read_id = r.id) >= ${today}`)}))`,
    sql`coalesce(m.status = 'active', false) DESC, ${read(sql`r.starts_on > ${today} - 7`)} DESC, g.member_count DESC, g.id`,
    20,
  );
  if (!groups.length) return { readings: [] };
  const { rows } = await sql<{ group_id: string; starts: string; parts: BookReading["parts"] }>`
    SELECT r.group_id, to_char(r.starts_on, 'YYYY-MM-DD') AS starts,
           json_agg(json_build_object('n', p.n, 'due', to_char(p.due_on, 'YYYY-MM-DD'),
             'done', EXISTS (SELECT 1 FROM community.group_part_done d WHERE d.part_id = p.id AND d.user_id = ${viewer}::uuid)) ORDER BY p.n) AS parts
    FROM community.group_read r JOIN community.group_read_part p ON p.read_id = r.id
    WHERE r.group_id = ANY(${groups.map((g) => g.id)}::uuid[]) AND r.finished_at IS NULL GROUP BY r.id`.execute(db);
  const reads = new Map(rows.map((r) => [r.group_id, r]));
  return {
    readings: groups.flatMap((g) => {
      const r = reads.get(g.id);
      return r ? [{ group: card(g), starts: r.starts, parts: r.parts }] : [];
    }),
  };
}

export async function groupPage(viewer: string | null, id: string): Promise<GroupPage> {
  const g = await groupFor(viewer, id);
  const [read, waiting] = await Promise.all([
    g.open ? readingOf(viewer, g.id) : undefined,
    runs(g.me)
      ? sql<{ n: number }>`SELECT ((SELECT count(*) FROM community.group_member WHERE group_id = ${g.id} AND status = 'pending')
          + (SELECT count(DISTINCT target_id) FROM ops.report WHERE group_id = ${g.id} AND resolved_at IS NULL))::int AS n`.execute(db).then((r) => r.rows[0].n)
      : 0,
  ]);
  return {
    ...card(g),
    closed: Boolean(g.closed_at),
    readOnly: g.readOnly,
    open: g.open,
    mutedUntil: g.muted_until && g.muted_until.getTime() > Date.now() ? g.muted_until.getTime() : undefined,
    owner: g.owner_handle ? { handle: g.owner_handle, name: g.owner_name! } : undefined,
    read,
    waiting,
  };
}

/** Start a group (with its first thread, so it never opens empty) or change its name, about and privacy. */
export async function putGroup(userId: string, id: string, b: Record<string, unknown>) {
  if (!uuid(id)) throw new ReaderError(400, "Group id must be a UUID.");
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const about = typeof b.about === "string" ? b.about.trim() : "";
  if (!fits(name, GROUP_NAME_MAX, GROUP_NAME_MIN)) throw new ReaderError(400, `Name: ${GROUP_NAME_MIN} to ${GROUP_NAME_MAX} characters.`);
  if (!fits(about, GROUP_ABOUT_MAX)) throw new ReaderError(400, `About: at most ${GROUP_ABOUT_MAX} characters.`);
  const there = await db.selectFrom("community.reading_group").select("id").where("id", "=", id).executeTakeFirst();
  if (there) {
    const g = await manage(userId, id, "owner");
    const isPrivate = g.who_posts === "members" && b.private === true;
    await db.transaction().execute(async (trx) => {
      await trx.updateTable("community.reading_group").set({ name, about: about || null, is_private: isPrivate }).where("id", "=", id).execute();
      // Open to all now: nobody is left waiting at the door.
      if (g.is_private && !isPrivate) await trx.updateTable("community.group_member").set({ status: "active", joined_at: new Date() }).where("group_id", "=", id).where("status", "=", "pending").execute();
    });
    return;
  }
  const channel = b.channel === true;
  const may = await mayHost(userId);
  if (!(channel ? may.channel : may.group)) throw new ReaderError(403, channel ? "Channels are by invitation for now." : "You can't start a group yet.");
  // The whole form first: a mistake in it must not use up one of today's groups.
  const first = b.first && typeof b.first === "object" ? (b.first as Record<string, unknown>) : {};
  const thread = await newThread(userId, first.id, channel, first);
  // No limit on a development server: trying things out makes many groups.
  if (process.env.NODE_ENV !== "development" && (await limited(`group:${userId}`, RATE.groupsCreated))) throw new ReaderError(429, "Too many new groups today.");
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("community.reading_group").values({ id, name, about: about || null, who_posts: channel ? "mods" : "members", is_private: !channel && b.private === true }).execute();
    await trx.insertInto("community.group_member").values({ group_id: id, user_id: userId, role: "owner" }).execute();
    await trx.insertInto("community.thread").values({ ...thread.row, group_id: id }).execute();
    await putBooks(trx, thread.row.id, thread.books);
  });
}

/** Closed for good: read-only and out of every list. */
export async function closeGroup(userId: string, id: string) {
  await manage(userId, id, "owner");
  await db.updateTable("community.reading_group").set({ closed_at: new Date() }).where("id", "=", id).execute();
}

export async function membership(userId: string, id: string, b: Record<string, unknown>) {
  const g = await groupFor(userId, id);
  if (b.join === false) {
    if (g.me === "owner") throw new ReaderError(409, "Hand the group over or close it first.");
    if (g.me === "banned") throw new ReaderError(403, "You can't join this group.");
    await db.deleteFrom("community.group_member").where("group_id", "=", id).where("user_id", "=", userId).where("role", "<>", "owner").where("status", "<>", "banned").execute();
    return { me: "none" };
  }
  if (g.me === "banned") throw new ReaderError(403, "You can't join this group.");
  if (g.me !== "none") return { me: g.me };
  if (g.readOnly) throw new ReaderError(409, "This group is closed.");
  if (await limited(`group-join:${userId}`, { max: 30, windowMs: 3_600_000 })) throw new ReaderError(429, "Too many groups at once. Try later.");
  const status = g.is_private ? "pending" : "active";
  await db.insertInto("community.group_member").values({ group_id: id, user_id: userId, status }).onConflict((oc) => oc.doNothing()).execute();
  if (status === "pending")
    await sql`INSERT INTO ops.notification (user_id, kind, actor_id, object_id)
              SELECT user_id, 'group_request', ${userId}, ${id} FROM community.group_member WHERE group_id = ${id} AND role IN ('owner', 'mod') ON CONFLICT DO NOTHING`.execute(db);
  return { me: g.is_private ? "pending" : "member" };
}

const ACTIONS = ["approve", "decline", "mod", "unmod", "mute", "unmute", "ban", "unban", "remove", "transfer"] as const;
type Action = (typeof ACTIONS)[number];
const OWNER_ONLY: Action[] = ["mod", "unmod", "transfer"];

/** The owner or a moderator acts on one person. Moderators can't touch the owner or each other. */
export async function actOnMember(userId: string, id: string, b: Record<string, unknown>) {
  const act = b.action as Action;
  if (!ACTIONS.includes(act)) throw new ReaderError(400, "Unknown action.");
  const g = await manage(userId, id, OWNER_ONLY.includes(act) ? "owner" : "mods");
  const who = await db
    .selectFrom("community.group_member as m")
    .innerJoin("identity.app_user as u", "u.id", "m.user_id")
    .select(["m.user_id", "m.role", "m.status"])
    .where("m.group_id", "=", id)
    .where("u.handle", "=", String(b.handle ?? "").slice(0, 30))
    .executeTakeFirst();
  if (!who || who.user_id === userId) throw new ReaderError(404, "Member not found.");
  if (who.role === "owner" || (who.role === "mod" && g.me !== "owner")) throw new ReaderError(403, "Only the owner can.");
  const need = act === "approve" || act === "decline" ? "pending" : act === "unban" ? "banned" : "active";
  if (who.status !== need) throw new ReaderError(409, "Already done.");
  const row = db.updateTable("community.group_member").where("group_id", "=", id).where("user_id", "=", who.user_id);
  const tell = (kind: "group_approved" | "group_role") => db.insertInto("ops.notification").values({ user_id: who.user_id, kind, actor_id: userId, object_id: id }).execute();
  switch (act) {
    case "approve":
      await row.set({ status: "active", joined_at: new Date() }).execute();
      return void (await tell("group_approved"));
    case "mod":
      await row.set({ role: "mod", muted_until: null }).execute();
      return void (await tell("group_role"));
    case "unmod":
      return void (await row.set({ role: "member" }).execute());
    case "mute":
      return void (await row.set({ muted_until: new Date(Date.now() + GROUP_MUTE_DAYS * 86_400_000) }).execute());
    case "unmute":
      return void (await row.set({ muted_until: null }).execute());
    case "ban":
      return void (await row.set({ status: "banned", role: "member" }).execute());
    case "transfer":
      await db.transaction().execute(async (trx) => {
        await trx.updateTable("community.group_member").set({ role: "mod" }).where("group_id", "=", id).where("user_id", "=", userId).execute();
        await trx.updateTable("community.group_member").set({ role: "owner", muted_until: null }).where("group_id", "=", id).where("user_id", "=", who.user_id).execute();
      });
      return void (await tell("group_role"));
    default: // decline, unban, remove: they may ask or join again
      await db.deleteFrom("community.group_member").where("group_id", "=", id).where("user_id", "=", who.user_id).execute();
  }
}

type PersonRow = { id: string; handle: string; name: string; avatar_key: string | null; avatar_version: number; is_demo: boolean; role: GroupRole; muted: boolean };
const avatar = (r: { id: string; avatar_key: string | null; avatar_version: number }) => (r.avatar_key ? `/api/avatar/${r.id}?v=${r.avatar_version}` : undefined);

/**
 * Members: the owner and moderators, then people reading what I read, then similar taste, then the newest.
 * A private account is listed to fellow members only.
 */
export async function groupPeople(viewer: string | null, id: string, q: string): Promise<GroupPeople> {
  const g = await groupFor(viewer, id);
  if (!g.open) throw new ReaderError(403, "Members only.");
  const inside = isIn(g.me);
  const term = q.trim().slice(0, 40).replace(/[\\%_]/g, "\\$&");
  const among = sql`SELECT gm.user_id FROM community.group_member gm WHERE gm.group_id = ${id} AND gm.status = 'active'`;
  const [people, same, similar] = await Promise.all([
    sql<PersonRow>`
      SELECT u.id, u.handle::text AS handle, coalesce(u.display_name, u.handle::text) AS name, u.avatar_key, u.avatar_version, u.is_demo, m.role,
             coalesce(m.muted_until > now(), false) AS muted
      FROM community.group_member m JOIN identity.app_user u ON u.id = m.user_id
      WHERE m.group_id = ${id} AND m.status = 'active' AND u.deleted_at IS NULL AND u.handle IS NOT NULL
        AND (${inside} OR NOT u.is_private) AND ${notBlocked(viewer, sql`u.id`)}
        AND ${term ? sql`(u.handle ILIKE ${`%${term}%`} OR u.display_name ILIKE ${`%${term}%`})` : sql`true`}
      ORDER BY m.user_id = ${viewer}::uuid DESC NULLS LAST, m.role = 'owner' DESC, m.role = 'mod' DESC, m.joined_at DESC LIMIT 200`.execute(db).then((r) => r.rows),
    viewer && inside ? readingTheSame(viewer, { among }) : [],
    viewer && inside ? similarTaste(viewer, { among }) : [],
  ]);
  const books = await bookRefs(same.map((s) => s.bookId));
  const sameBy = new Map(same.map((s) => [s.handle, books.get(s.bookId)]));
  const common = new Map(similar.map((s) => [s.handle, s.common]));
  const list: GroupMember[] = people.map((p) => ({
    handle: p.handle,
    name: p.name,
    avatar: avatar(p),
    demo: p.is_demo || undefined,
    role: p.role,
    me: p.id === viewer || undefined,
    muted: (runs(g.me) && p.muted) || undefined,
    why: sameBy.get(p.handle) || common.get(p.handle) ? { same: sameBy.get(p.handle), common: common.get(p.handle) } : undefined,
  }));
  const rank = (m: GroupMember) => (m.me ? 0 : m.role === "owner" ? 1 : m.role === "mod" ? 2 : m.why?.same ? 3 : m.why?.common ? 4 - m.why.common / 1000 : 5);
  return { members: list.sort((a, b2) => rank(a) - rank(b2)), total: g.member_count };
}

/** Title and address of works by id. */
async function bookRefs(ids: string[]): Promise<Map<string, BookRef>> {
  if (!ids.length) return new Map();
  const { rows } = await sql<{ id: string; title: string; slug: string | null }>`SELECT w.id, ${shownTitle} AS title, ${slugOf(sql`w.id`)} AS slug FROM catalog.work w WHERE w.id = ANY(${ids}::uuid[])`.execute(db);
  return new Map(rows.map((r) => [r.id, r]));
}

// ── books and reading together ───────────────────────────────────────────

export async function groupBooks(viewer: string | null, id: string): Promise<GroupBooks> {
  const g = await groupFor(viewer, id);
  if (!g.open) throw new ReaderError(403, "Members only.");
  const [reads, wants] = await Promise.all([
    sql<{ work_id: string; finished_at: Date | null }>`SELECT work_id, finished_at FROM community.group_read WHERE group_id = ${id} AND (finished_at IS NULL OR ${isShared(sql`work_id`)}) ORDER BY finished_at DESC NULLS FIRST LIMIT 100`.execute(db),
    sql<{ work_id: string; votes: number; voted: boolean; mine: boolean }>`
      SELECT s.work_id, count(v.user_id)::int AS votes, coalesce(bool_or(v.user_id = ${viewer}::uuid), false) AS voted, coalesce(s.suggested_by = ${viewer}::uuid, false) AS mine
      FROM community.group_suggestion s LEFT JOIN community.group_vote v ON v.group_id = s.group_id AND v.work_id = s.work_id
      WHERE s.group_id = ${id} AND ${isShared(sql`s.work_id`)} GROUP BY s.group_id, s.work_id ORDER BY votes DESC, s.created_at`.execute(db),
  ]);
  const ref = await bookRefs([...reads.rows, ...wants.rows].map((r) => r.work_id));
  const of = (w: string) => ref.get(w) ?? { id: w, slug: null, title: "" };
  const now = reads.rows.find((r) => !r.finished_at);
  return {
    now: now && of(now.work_id),
    past: reads.rows.filter((r) => r.finished_at).map((r) => ({ book: of(r.work_id), finished: r.finished_at!.getTime() })),
    suggested: wants.rows.map((s) => ({ book: of(s.work_id), votes: s.votes, voted: s.voted, mine: s.mine })),
  };
}

/** A catalog book for a group or a thread (merged ids followed), or 404. One read in private is nobody's topic; `had`: what was there before may stay. */
export async function workId(x: unknown, had: string[] = []): Promise<string> {
  const w = uuid(x) ? await canonicalWork(x) : null;
  if (!w) throw new ReaderError(404, "Book not found.");
  if (!w.caps.shared && !had.includes(w.id)) throw new ReaderError(400, "This kind of book can't be added here.");
  return w.id;
}

const talker = async (userId: string, id: string) => {
  const g = await groupFor(userId, id);
  const no = mayTalk(g);
  if (no) throw new ReaderError(403, no);
  return g;
};

/** Suggest a book for the next reading (my vote with it), vote, take a vote back, or take a suggestion away. */
export async function onSuggestion(userId: string, id: string, b: Record<string, unknown>) {
  const g = await talker(userId, id);
  if (!uuid(b.workId)) throw new ReaderError(400, "Choose a book.");
  const key = { group_id: id, work_id: b.workId };
  const vote = (on: typeof db | Transaction<DB> = db) => on.insertInto("community.group_vote").values({ ...key, user_id: userId }).onConflict((oc) => oc.doNothing()).execute();
  if (b.action === "suggest") {
    key.work_id = await workId(b.workId);
    await db.transaction().execute(async (trx) => {
      await oneAtATime(trx, `group-suggestions:${id}`);
      const n = await trx.selectFrom("community.group_suggestion").select((eb) => eb.fn.countAll<number>().as("n")).where("group_id", "=", id).executeTakeFirst();
      if (Number(n?.n ?? 0) >= GROUP_SUGGESTIONS_MAX) throw new ReaderError(409, `At most ${GROUP_SUGGESTIONS_MAX} suggestions. Vote for one of them.`);
      await trx.insertInto("community.group_suggestion").values({ ...key, suggested_by: userId }).onConflict((oc) => oc.doNothing()).execute();
      await vote(trx);
    });
    return;
  }
  const s = await db.selectFrom("community.group_suggestion").select("suggested_by").where("group_id", "=", id).where("work_id", "=", key.work_id).executeTakeFirst();
  if (!s) throw new ReaderError(404, "Suggestion not found.");
  if (b.action === "vote") return void (await vote());
  if (b.action === "unvote") return void (await db.deleteFrom("community.group_vote").where("group_id", "=", id).where("work_id", "=", key.work_id).where("user_id", "=", userId).execute());
  if (b.action !== "remove") throw new ReaderError(400, "Unknown action.");
  if (s.suggested_by !== userId && !runs(g.me)) throw new ReaderError(403, "Only the owner and moderators can.");
  await db.deleteFrom("community.group_suggestion").where("group_id", "=", id).where("work_id", "=", key.work_id).execute();
}

function partsFrom(x: unknown): { label: string; due: string }[] {
  const parts = Array.isArray(x) ? x : [];
  if (parts.length < 1 || parts.length > 12) throw new ReaderError(400, "1 to 12 parts.");
  let last = "";
  return parts.map((p, i) => {
    const label = String((p as { label?: unknown })?.label ?? "").trim() || String(i + 1);
    const due = String((p as { due?: unknown })?.due ?? "");
    if (!fits(label, READ_PART_MAX, 1)) throw new ReaderError(400, "Name every part.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || !Number.isFinite(Date.parse(due)) || due <= last) throw new ReaderError(400, "Each part needs a later date than the one before.");
    last = due;
    return { label, due };
  });
}

/** Read a book together: start (one at a time), change the parts' names and dates, mark a part done, finish. */
export async function onReading(userId: string, id: string, b: Record<string, unknown>) {
  if (b.action === "done") {
    await talker(userId, id);
    if (!uuid(b.partId)) throw new ReaderError(404, "Part not found.");
    // Done with week 3 = done with weeks 1 to 3; undoing takes back that one and later ones.
    const on = b.on !== false;
    const { rows } = await sql<{ id: string }>`
      SELECT p.id FROM community.group_read_part p JOIN community.group_read r ON r.id = p.read_id
      JOIN community.group_read_part x ON x.read_id = p.read_id AND x.id = ${b.partId}
      WHERE r.group_id = ${id} AND ${on ? sql`p.n <= x.n` : sql`p.n >= x.n`}`.execute(db);
    if (!rows.length) throw new ReaderError(404, "Part not found.");
    if (on) await db.insertInto("community.group_part_done").values(rows.map((r) => ({ part_id: r.id, user_id: userId }))).onConflict((oc) => oc.doNothing()).execute();
    else await db.deleteFrom("community.group_part_done").where("user_id", "=", userId).where("part_id", "in", rows.map((r) => r.id)).execute();
    return;
  }
  const g = await manage(userId, id);
  const now = await db.selectFrom("community.group_read").select(["id", "work_id"]).where("group_id", "=", id).where("finished_at", "is", null).executeTakeFirst();
  if (b.action === "finish") {
    if (now) await db.updateTable("community.group_read").set({ finished_at: new Date() }).where("id", "=", now.id).execute();
    return;
  }
  const parts = partsFrom(b.parts);
  if (b.action === "edit") {
    if (!now) throw new ReaderError(404, "Nothing is being read.");
    const old = await db.selectFrom("community.group_read_part").select(["id", "n"]).where("read_id", "=", now.id).orderBy("n").execute();
    // Weekly threads belong to their parts, so the number of parts stays.
    if (old.length !== parts.length) throw new ReaderError(400, "The number of parts can't change.");
    await db.transaction().execute(async (trx) => {
      for (const [i, p] of old.entries()) {
        await trx.updateTable("community.group_read_part").set({ label: parts[i].label, due_on: parts[i].due }).where("id", "=", p.id).execute();
        await trx.updateTable("community.thread").set({ title: parts[i].label }).where("part_id", "=", p.id).execute();
      }
    });
    return;
  }
  if (b.action !== "start") throw new ReaderError(400, "Unknown action.");
  if (now) throw new ReaderError(409, "Finish the current book first.");
  const starts = String(b.starts ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(starts) || !Number.isFinite(Date.parse(starts)) || parts[0].due < starts) throw new ReaderError(400, "Choose the start day.");
  const work = await workId(b.workId);
  const readId = randomUUID();
  await db.transaction().execute(async (trx) => {
    await trx.insertInto("community.group_read").values({ id: readId, group_id: g.id, work_id: work, starts_on: starts, started_by: userId }).execute();
    for (const [i, p] of parts.entries()) {
      const part = randomUUID();
      await trx.insertInto("community.group_read_part").values({ id: part, read_id: readId, n: i + 1, label: p.label, due_on: p.due }).execute();
      const thread = randomUUID();
      await trx.insertInto("community.thread").values({ id: thread, group_id: g.id, author_id: userId, title: p.label, part_id: part, has_spoiler: true }).execute();
      await putBooks(trx, thread, [work]);
    }
    await trx.deleteFrom("community.group_suggestion").where("group_id", "=", id).where("work_id", "=", work).execute();
    await sql`INSERT INTO ops.notification (user_id, kind, actor_id, object_id)
              SELECT user_id, 'group_read', ${userId}, ${id} FROM community.group_member WHERE group_id = ${id} AND status = 'active' AND user_id <> ${userId} LIMIT 5000`.execute(trx);
  });
}

// ── the owner's and moderators' desk ─────────────────────────────────────

export async function groupDesk(userId: string, id: string): Promise<GroupDesk> {
  await manage(userId, id);
  const people = (status: string) =>
    sql<PersonRow & { joined_at: Date }>`
      SELECT u.id, u.handle::text AS handle, coalesce(u.display_name, u.handle::text) AS name, u.avatar_key, u.avatar_version, m.joined_at
      FROM community.group_member m JOIN identity.app_user u ON u.id = m.user_id
      WHERE m.group_id = ${id} AND m.status = ${status} AND u.deleted_at IS NULL ORDER BY m.joined_at LIMIT 200`.execute(db).then((r) => r.rows);
  const [requests, banned, reports] = await Promise.all([
    people("pending"),
    people("banned"),
    sql<{ target_type: "thread" | "comment"; target_id: string; reason: string; notes: string[]; n: number; thread_id: string; text: string | null; by: string | null; hidden: boolean }>`
      SELECT x.*, coalesce(t.id, c.target_id) AS thread_id, coalesce(c.body, t.title || coalesce(E'\\n' || t.body, '')) AS text,
             coalesce(u.display_name, u.handle::text) AS by, coalesce(t.hidden_at, c.hidden_at) IS NOT NULL AS hidden
      FROM (SELECT target_type, target_id, mode() WITHIN GROUP (ORDER BY reason) AS reason, array_remove(array_agg(note), NULL) AS notes, count(*)::int AS n
            FROM ops.report WHERE group_id = ${id} AND resolved_at IS NULL GROUP BY target_type, target_id) x
      LEFT JOIN community.thread t ON x.target_type = 'thread' AND t.id = x.target_id AND t.deleted_at IS NULL
      LEFT JOIN community.comment c ON x.target_type = 'comment' AND c.id = x.target_id AND c.deleted_at IS NULL
      LEFT JOIN identity.app_user u ON u.id = coalesce(t.author_id, c.author_id)
      WHERE t.id IS NOT NULL OR c.id IS NOT NULL ORDER BY x.n DESC LIMIT 100`.execute(db),
  ]);
  return {
    requests: requests.map((r) => ({ handle: r.handle, name: r.name, avatar: avatar(r), at: r.joined_at.getTime() })),
    banned: banned.map((r) => ({ handle: r.handle, name: r.name })),
    reports: reports.rows.map((r): GroupReport => ({ id: r.target_id, type: r.target_type, targetId: r.target_id, threadId: r.thread_id, reason: r.reason, notes: r.notes, text: (r.text ?? "").slice(0, 400), by: r.by ?? undefined, count: r.n, hidden: r.hidden })),
  };
}

/** Keep what was reported (it shows again), or remove it. */
export async function decideReport(userId: string, id: string, b: Record<string, unknown>) {
  await manage(userId, id);
  if (!uuid(b.targetId) || typeof b.keep !== "boolean") throw new ReaderError(400, "Unknown report.");
  const { keep, targetId } = b;
  await db.transaction().execute(async (trx) => {
    const done = await trx
      .updateTable("ops.report")
      .set({ resolved_at: new Date(), resolved_by: userId, resolution: keep ? "kept" : "removed" })
      .where("group_id", "=", id).where("target_id", "=", targetId).where("resolved_at", "is", null)
      .returning("target_type").execute();
    if (!done.length) throw new ReaderError(404, "Already decided.");
    const set = keep ? { hidden_at: null } : { deleted_at: new Date() };
    if (done[0].target_type === "thread") await trx.updateTable("community.thread").set(set).where("id", "=", targetId).where("group_id", "=", id).execute();
    else await trx.updateTable("community.comment").set(set).where((eb) => (keep ? eb("id", "=", targetId) : eb.or([eb("id", "=", targetId), eb("parent_id", "=", targetId)]))).where("deleted_at", "is", null).execute();
  });
}

// ── picture ──────────────────────────────────────────────────────────────

/** Under .data/ like shelf photos: one file per group, replaced in place. */
const DIR = path.join(process.cwd(), ".data", "group-pictures");
const clear = async (id: string) => {
  for (const ext of ["webp", "jpg"]) await rm(path.join(DIR, `${id}.${ext}`), { force: true });
};

export async function setPicture(userId: string, id: string, sent: Buffer) {
  await manage(userId, id, "owner");
  const bytes = await cleanPicture(sent, { w: PICTURE_PX, h: PICTURE_PX, maxBytes: PICTURE_MAX_BYTES });
  await mkdir(DIR, { recursive: true });
  const key = `${id}.webp`;
  const tmp = path.join(DIR, `${key}.${randomUUID()}.tmp`);
  await writeFile(tmp, bytes);
  await clear(id);
  await rename(tmp, path.join(DIR, key));
  const r = await db.updateTable("community.reading_group").set((eb) => ({ picture_key: key, picture_version: eb("picture_version", "+", 1) })).where("id", "=", id).returning(["id", "picture_key", "picture_version"]).executeTakeFirstOrThrow();
  return { picture: pictureUrl(r) };
}

export async function removePicture(userId: string, id: string) {
  await manage(userId, id, "owner");
  await db.updateTable("community.reading_group").set({ picture_key: null }).where("id", "=", id).execute();
  await clear(id);
}

export async function readPicture(viewer: string | null, id: string): Promise<{ bytes: Buffer; type: PhotoType } | null> {
  const g = await groupFor(viewer, id).catch(() => null);
  if (!g?.picture_key || !/^[0-9a-f-]{36}\.(webp|jpg)$/i.test(g.picture_key)) return null;
  const bytes = await readFile(path.join(DIR, g.picture_key)).catch(() => null);
  return bytes && { bytes, type: g.picture_key.endsWith("webp") ? "image/webp" : "image/jpeg" };
}
