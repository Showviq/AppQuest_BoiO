import "server-only";
import { sql } from "kysely";
import { limited } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { COMMENT_MAX, RATE, REPORTER_MIN_DAYS, REPORTS_TO_HIDE, REPORT_NOTE_MAX, countChars } from "@/lib/limits";
import { REPORT_REASONS, type NotificationKind, type ReportReason, type ReviewComment, type TalkType, UUID_RE } from "@/lib/reader-data";
import { ReaderError } from "./library";
import { groupFor } from "./groups";
import { findPost } from "./posts";
import { findThread, heartThread, moderatesThread, refusesTalk, runsGroup, threadFollowers } from "./threads";

/**
 * Hearts, two-level comments and reports on things that are not reviews (D-079). Each kind says how to
 * find its item for a viewer (visible to them, neither side blocked); everything else is shared.
 * Reviews keep their own module (talk.ts): they also have series reviews and "comments off".
 */

/** `pinned`: the comment its owner keeps first (author posts). */
/** `groupId`: its group, whose owner and moderators decide reports on it. */
type Target = { ownerId: string; pinned?: string | null; groupId?: string; /** Mine to manage, whoever posted it. */ ours?: boolean; /** A publisher's post: who typed it is not shown. */ unnamed?: boolean };
type Kind = {
  find: (viewer: string | null, id: string) => Promise<Target | undefined>;
  /** Absent = can only be reported (a comment, a group). */
  notify?: { heart?: NotificationKind; comment: NotificationKind; reply: NotificationKind };
  /** Why this reader can't take part here now (not a member, muted). */
  refuses?: (userId: string, id: string) => Promise<string | null>;
  /** May remove other people's comments here, besides the owner. */
  moderates?: (userId: string, id: string) => Promise<boolean>;
  /** Readers to tell about new comments besides the owner and the one replied to. */
  followers?: (id: string) => Promise<string[]>;
  /** Absent = no hearts: author posts have likes and dislikes (posts.ts). */
  heart?: (userId: string, id: string, on: boolean) => Promise<number>;
  /** The owner's own comments carry the Author badge. */
  authorBadge?: boolean;
  hide: (id: string, hidden: boolean) => Promise<unknown>;
};

const KINDS: Record<TalkType, Kind> = {
  shelf: {
    async find(viewer, id) {
      const r = await sql<{ owner_id: string }>`
        SELECT s.owner_id FROM social.shelf s
        WHERE s.id = ${id} AND s.deleted_at IS NULL
          AND (s.owner_id = ${viewer}::uuid OR (s.is_public AND s.hidden_at IS NULL AND social.can_view(${viewer}::uuid, s.owner_id)))`.execute(db);
      return r.rows[0] && { ownerId: r.rows[0].owner_id };
    },
    notify: { heart: "shelf_heart", comment: "shelf_comment", reply: "shelf_reply" },
    async heart(userId, id, on) {
      if (on) await db.insertInto("social.shelf_heart").values({ user_id: userId, shelf_id: id }).onConflict((oc) => oc.doNothing()).execute();
      else await db.deleteFrom("social.shelf_heart").where("user_id", "=", userId).where("shelf_id", "=", id).execute();
      const n = await db.selectFrom("social.shelf").select("heart_count").where("id", "=", id).executeTakeFirst();
      return n?.heart_count ?? 0;
    },
    hide: (id, hidden) => db.updateTable("social.shelf").set({ hidden_at: hidden ? new Date() : null }).where("id", "=", id).execute(),
  },
  author_post: {
    find: findPost,
    notify: { comment: "post_comment", reply: "post_reply" },
    authorBadge: true,
    hide: (id, hidden) => db.updateTable("community.author_post").set({ hidden_at: hidden ? new Date() : null }).where("id", "=", id).execute(),
  },
  thread: {
    find: findThread,
    notify: { heart: "thread_heart", comment: "thread_comment", reply: "thread_reply" },
    refuses: refusesTalk,
    moderates: moderatesThread,
    followers: threadFollowers,
    heart: heartThread,
    hide: (id, hidden) => db.updateTable("community.thread").set({ hidden_at: hidden ? new Date() : null }).where("id", "=", id).execute(),
  },
  // A comment in a group's thread.
  comment: {
    async find(viewer, id) {
      const c = await db.selectFrom("community.comment").select(["author_id", "target_id"]).where("id", "=", id).where("target_type", "=", "thread").where("deleted_at", "is", null).executeTakeFirst();
      const thread = c && (await findThread(viewer, c.target_id));
      return thread && c.author_id ? { ownerId: c.author_id, groupId: thread.groupId } : undefined;
    },
    hide: (id, hidden) => db.updateTable("community.comment").set({ hidden_at: hidden ? new Date() : null }).where("id", "=", id).execute(),
  },
  group: {
    async find(viewer, id) {
      await groupFor(viewer, id);
      const o = await db.selectFrom("community.group_member").select("user_id").where("group_id", "=", id).where("role", "=", "owner").executeTakeFirst();
      return { ownerId: o?.user_id ?? "" };
    },
    hide: (id, hidden) => db.updateTable("community.reading_group").set({ hidden_at: hidden ? new Date() : null }).where("id", "=", id).execute(),
  },
};

const isType = (x: unknown): x is TalkType => typeof x === "string" && Object.hasOwn(KINDS, x);

async function target(viewer: string | null, type: unknown, id: unknown) {
  if (!isType(type) || typeof id !== "string" || !UUID_RE.test(id)) throw new ReaderError(404, "Not found.");
  const found = await KINDS[type].find(viewer, id);
  if (!found) throw new ReaderError(404, "Not found.");
  return { type, id, kind: KINDS[type], ...found };
}

export async function heartOn(userId: string, b: Record<string, unknown>) {
  const x = await target(userId, b.type, b.id);
  if (!x.kind.heart || !x.kind.notify?.heart) throw new ReaderError(400, "No hearts here.");
  if (x.ownerId === userId) throw new ReaderError(400, "You can't heart your own.");
  const no = await x.kind.refuses?.(userId, x.id);
  if (no && b.on === true) throw new ReaderError(403, no);
  const hearts = await x.kind.heart(userId, x.id, b.on === true);
  if (b.on === true && x.ownerId)
    await sql`INSERT INTO ops.notification (user_id, kind, actor_id, object_id)
              VALUES (${x.ownerId}, ${x.kind.notify.heart}, ${userId}, ${x.id}) ON CONFLICT DO NOTHING`.execute(db);
  return { hearts };
}

/** Comments the viewer may see: deleted, hidden and blocked readers' ones are left out. */
export async function commentsOn(viewer: string | null, type: string, id: string): Promise<{ comments: ReviewComment[] }> {
  const x = await target(viewer, type, id);
  // The pinned one and the newest 500, oldest first.
  const { rows } = await sql<{ id: string; parent_id: string | null; author_id: string; body: string; created_at: Date; handle: string; name: string | null }>`
    SELECT * FROM (SELECT c.id, c.parent_id, c.author_id, c.body, c.created_at, u.handle::text AS handle, u.display_name AS name
    FROM community.comment c JOIN identity.app_user u ON u.id = c.author_id AND u.deleted_at IS NULL
    WHERE c.target_type = ${x.type} AND c.target_id = ${x.id} AND c.deleted_at IS NULL AND c.hidden_at IS NULL
      AND (${viewer}::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM social.block b
            WHERE (b.blocker_id = c.author_id AND b.blocked_id = ${viewer}::uuid) OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = c.author_id)))
    ORDER BY c.id IS NOT DISTINCT FROM ${x.pinned ?? null}::uuid DESC, c.created_at DESC LIMIT 500) y ORDER BY created_at`.execute(db);
  const shape = (c: (typeof rows)[number]): ReviewComment => ({
    id: c.id,
    handle: c.author_id === viewer ? "me" : c.handle,
    name: c.name ?? c.handle,
    text: c.body,
    created: new Date(c.created_at).getTime(),
    mine: c.author_id === viewer || undefined,
    author: (x.kind.authorBadge && !x.unnamed && c.author_id === x.ownerId) || undefined,
    pinned: (!c.parent_id && c.id === x.pinned) || undefined,
  });
  const top = rows.filter((c) => !c.parent_id).map(shape);
  const byId = new Map(top.map((c) => [c.id, c]));
  for (const c of rows) {
    const parent = c.parent_id ? byId.get(c.parent_id) : undefined;
    if (parent) (parent.replies ??= []).push(shape(c));
  }
  if (x.pinned) top.sort((a, c) => Number(c.pinned ?? false) - Number(a.pinned ?? false));
  return { comments: top };
}

/** Comment, or reply to a top-level comment. The id is the client's, so a retry is one comment. */
export async function addCommentOn(userId: string, b: Record<string, unknown>) {
  const id = String(b.id ?? "");
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Comment id must be a UUID.");
  if (!text) throw new ReaderError(400, "Write something first.");
  if (countChars(text) > COMMENT_MAX) throw new ReaderError(400, `At most ${COMMENT_MAX} characters.`);
  const x = await target(userId, b.type, b.targetId);
  const { notify } = x.kind;
  if (!notify) throw new ReaderError(400, "No comments here.");
  const no = await x.kind.refuses?.(userId, x.id);
  if (no) throw new ReaderError(403, no);
  if (await limited(`comment:${userId}`, RATE.commentsAndReplies)) throw new ReaderError(429, "Too many comments. Try again in a few minutes.");
  let parentAuthor: string | null = null;
  const parentId = typeof b.parentId === "string" && UUID_RE.test(b.parentId) ? b.parentId : null;
  if (parentId) {
    const p = await db
      .selectFrom("community.comment")
      .select(["author_id", "parent_id"])
      .where("id", "=", parentId)
      .where("target_type", "=", x.type)
      .where("target_id", "=", x.id)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (!p || p.parent_id) throw new ReaderError(400, "Reply to a comment here.");
    parentAuthor = p.author_id;
  }
  const following = (await x.kind.followers?.(x.id)) ?? [];
  await db.transaction().execute(async (trx) => {
    const added = await trx
      .insertInto("community.comment")
      .values({ id, target_type: x.type, target_id: x.id, parent_id: parentId, author_id: userId, body: text })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!added) return;
    const notes: { user_id: string; kind: NotificationKind }[] = [];
    if (parentAuthor && parentAuthor !== userId) notes.push({ user_id: parentAuthor, kind: notify.reply });
    if (x.ownerId && x.ownerId !== userId && x.ownerId !== parentAuthor) notes.push({ user_id: x.ownerId, kind: notify.comment });
    for (const f of following) if (f !== userId && f !== x.ownerId && f !== parentAuthor) notes.push({ user_id: f, kind: notify.comment });
    if (notes.length) await trx.insertInto("ops.notification").values(notes.map((n) => ({ ...n, actor_id: userId, object_id: x.id }))).execute();
  });
}

/** Delete a comment and its replies: the writer, the owner of what it is on, or its group's moderators. */
export async function removeCommentOn(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Comment not found.");
  const c = await db.selectFrom("community.comment").select(["author_id", "target_type", "target_id"]).where("id", "=", id).where("deleted_at", "is", null).executeTakeFirst();
  if (!c || !isType(c.target_type)) throw new ReaderError(404, "Comment not found.");
  if (c.author_id !== userId) {
    const x = await target(userId, c.target_type, c.target_id);
    if (x.ownerId !== userId && !x.ours && !(await x.kind.moderates?.(userId, x.id))) throw new ReaderError(404, "Comment not found.");
  }
  await db
    .updateTable("community.comment")
    .set({ deleted_at: new Date() })
    .where((eb) => eb.or([eb("id", "=", id), eb("parent_id", "=", id)]))
    .where("deleted_at", "is", null)
    .execute();
}

/** One report per reader and item. Enough of them hide it until staff decide. */
export async function report(userId: string, b: Record<string, unknown>) {
  const x = await target(userId, b.type, b.id);
  if (x.ownerId === userId) throw new ReaderError(400, "This is your own.");
  if (!REPORT_REASONS.includes(b.reason as ReportReason)) throw new ReaderError(400, "Choose a reason.");
  if (await limited(`talk-report:${userId}`, RATE.reports)) throw new ReaderError(429, "Too many reports today.");
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim().slice(0, REPORT_NOTE_MAX) : null;
  // What a group's own owner or moderator wrote is for staff to judge, not for them.
  const groupId = x.groupId && !(await runsGroup(x.ownerId, x.groupId)) ? x.groupId : null;
  await db
    .insertInto("ops.report")
    .values({ reporter_id: userId, target_type: x.type, target_id: x.id, reason: String(b.reason), note, group_id: groupId })
    .onConflict((oc) => oc.doNothing())
    .execute();
  const open = await db
    .selectFrom("ops.report as r")
    .innerJoin("identity.app_user as u", "u.id", "r.reporter_id")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("r.target_type", "=", x.type)
    .where("r.target_id", "=", x.id)
    .where("r.resolved_at", "is", null)
    .where("u.created_at", "<", new Date(Date.now() - REPORTER_MIN_DAYS * 86_400_000))
    .executeTakeFirst();
  if (Number(open?.n ?? 0) >= REPORTS_TO_HIDE) await x.kind.hide(x.id, true);
}
