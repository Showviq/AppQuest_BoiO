import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";
import { UUID_RE, type Notification, type NotificationKind, type ReviewComment } from "@/lib/reader-data";
import { ReaderError } from "./library";

/**
 * Talk around reviews (D-028, D-039): hearts, two-level comments the reviewer can turn off, saved
 * shelves and the notifications they make. Everything checks that the viewer may see the review or
 * shelf (social.can_view) and that neither reader blocked the other.
 */

export const COMMENT_MAX = 1000;

/** A live review the viewer may see, with its owner. Not found otherwise (same answer for hidden and missing). */
async function visibleLog(viewer: string, logId: string) {
  if (!UUID_RE.test(logId)) throw new ReaderError(404, "Review not found.");
  const r = await sql<{ kind: "log" | "series_review"; user_id: string; comments_off: boolean }>`
    SELECT l.kind, l.user_id, l.comments_off FROM library.review_ref l
    WHERE l.id = ${logId}
      AND social.can_view(${viewer}::uuid, l.user_id)
      AND NOT EXISTS (SELECT 1 FROM social.block b WHERE (b.blocker_id = l.user_id AND b.blocked_id = ${viewer}::uuid)
                                                    OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = l.user_id))`.execute(db);
  const log = r.rows[0];
  if (!log) throw new ReaderError(404, "Review not found.");
  return log;
}

// ── hearts ───────────────────────────────────────────────────────────────

/** Heart or unheart a review of a book or a series (never your own). Returns the new count. */
export async function setHeart(userId: string, logId: string, on: boolean): Promise<number> {
  const log = await visibleLog(userId, logId);
  if (log.user_id === userId) throw new ReaderError(400, "You can't heart your own review.");
  await db.transaction().execute(async (trx) => {
    if (on) {
      const added =
        log.kind === "log"
          ? await trx.insertInto("library.log_heart").values({ user_id: userId, log_id: logId }).onConflict((oc) => oc.doNothing()).returning("user_id").executeTakeFirst()
          : await trx.insertInto("library.series_review_heart").values({ user_id: userId, review_id: logId }).onConflict((oc) => oc.doNothing()).returning("user_id").executeTakeFirst();
      if (added)
        await trx
          .insertInto("ops.notification")
          .values({ user_id: log.user_id, kind: "heart", actor_id: userId, object_id: logId })
          .onConflict((oc) => oc.columns(["user_id", "actor_id", "object_id"]).where("kind", "=", "heart").doNothing())
          .execute();
    } else if (log.kind === "log") {
      await trx.deleteFrom("library.log_heart").where("user_id", "=", userId).where("log_id", "=", logId).execute();
    } else {
      await trx.deleteFrom("library.series_review_heart").where("user_id", "=", userId).where("review_id", "=", logId).execute();
    }
  });
  const n = await db.selectFrom(log.kind === "log" ? "library.log" : "library.series_review").select("heart_count").where("id", "=", logId).executeTakeFirst();
  return n?.heart_count ?? 0;
}

export async function myHearts(userId: string): Promise<string[]> {
  const [logs, series] = await Promise.all([
    db.selectFrom("library.log_heart").select("log_id as id").where("user_id", "=", userId).orderBy("created_at", "desc").limit(2000).execute(),
    db.selectFrom("library.series_review_heart").select("review_id as id").where("user_id", "=", userId).orderBy("created_at", "desc").limit(500).execute(),
  ]);
  return [...logs, ...series].map((r) => r.id);
}

// ── comments ─────────────────────────────────────────────────────────────

/** A review's comments the viewer may see: blocked readers' comments are left out, deleted ones too. */
export async function comments(viewer: string | null, logId: string): Promise<{ comments: ReviewComment[]; off: boolean }> {
  if (!UUID_RE.test(logId)) throw new ReaderError(404, "Review not found.");
  const r = await sql<{ user_id: string; comments_off: boolean }>`
    SELECT l.user_id, l.comments_off FROM library.review_ref l
    WHERE l.id = ${logId}
      AND social.can_view(${viewer}::uuid, l.user_id)
      AND (${viewer}::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM social.block b
            WHERE (b.blocker_id = l.user_id AND b.blocked_id = ${viewer}::uuid) OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = l.user_id)))`.execute(db);
  const log = r.rows[0];
  if (!log) throw new ReaderError(404, "Review not found.");
  const rows = await sql<{ id: string; parent_id: string | null; author_id: string; body: string; created_at: Date; handle: string; name: string | null }>`
    SELECT c.id, c.parent_id, c.author_id, c.body, c.created_at, u.handle, u.display_name AS name
    FROM community.comment c JOIN identity.app_user u ON u.id = c.author_id AND u.deleted_at IS NULL
    WHERE c.target_type IN ('log', 'series_review') AND c.target_id = ${logId} AND c.deleted_at IS NULL AND c.hidden_at IS NULL
      AND (${viewer}::uuid IS NULL OR NOT EXISTS (SELECT 1 FROM social.block b
            WHERE (b.blocker_id = c.author_id AND b.blocked_id = ${viewer}::uuid) OR (b.blocker_id = ${viewer}::uuid AND b.blocked_id = c.author_id)))
    ORDER BY c.created_at
    LIMIT 500`.execute(db);
  const shape = (c: (typeof rows.rows)[number]): ReviewComment => ({
    id: c.id,
    handle: c.author_id === viewer ? "me" : c.handle,
    name: c.name ?? c.handle,
    text: c.body,
    created: new Date(c.created_at).getTime(),
    mine: c.author_id === viewer || undefined,
  });
  const top = rows.rows.filter((c) => !c.parent_id).map(shape);
  for (const c of rows.rows.filter((x) => x.parent_id)) {
    const p = top.find((t) => t.id === c.parent_id);
    if (p) (p.replies ??= []).push(shape(c));
  }
  return { comments: top, off: log.comments_off };
}

/** Comment on a review, or reply to a top-level comment. The id is the client's (a retry is one comment). */
export async function addComment(userId: string, b: Record<string, unknown>) {
  const id = String(b.id ?? "");
  const logId = String(b.logId ?? "");
  const parentId = b.parentId == null ? null : String(b.parentId);
  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Comment id must be a UUID.");
  if (!text) throw new ReaderError(400, "Write something first.");
  if (text.length > COMMENT_MAX) throw new ReaderError(400, `At most ${COMMENT_MAX} characters.`);
  const log = await visibleLog(userId, logId);
  if (log.comments_off && log.user_id !== userId) throw new ReaderError(403, "Comments are off for this review.");
  let parentAuthor: string | null = null;
  if (parentId) {
    const p = await db
      .selectFrom("community.comment")
      .select(["author_id", "parent_id"])
      .where("id", "=", parentId)
      .where("target_type", "=", log.kind)
      .where("target_id", "=", logId)
      .where("deleted_at", "is", null)
      .executeTakeFirst();
    if (!p || p.parent_id) throw new ReaderError(400, "Reply to a comment on this review.");
    parentAuthor = p.author_id;
  }
  await db.transaction().execute(async (trx) => {
    const added = await trx
      .insertInto("community.comment")
      .values({ id, target_type: log.kind, target_id: logId, parent_id: parentId, author_id: userId, body: text })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!added) return;
    const notes: { user_id: string; kind: NotificationKind }[] = [];
    if (log.user_id !== userId) notes.push({ user_id: log.user_id, kind: "comment" });
    if (parentAuthor && parentAuthor !== userId && parentAuthor !== log.user_id) notes.push({ user_id: parentAuthor, kind: "reply" });
    if (notes.length) await trx.insertInto("ops.notification").values(notes.map((n) => ({ ...n, actor_id: userId, object_id: logId }))).execute();
  });
}

/** Delete a comment: its writer, or the reviewer on their own review. Replies go with it. */
export async function removeComment(userId: string, commentId: string) {
  if (!UUID_RE.test(commentId)) throw new ReaderError(404, "Comment not found.");
  const r = await sql<{ id: string }>`
    UPDATE community.comment c SET deleted_at = now()
    FROM library.review_ref l
    WHERE c.id = ${commentId} AND c.deleted_at IS NULL AND l.id = c.target_id AND c.target_type = l.kind
      AND (c.author_id = ${userId}::uuid OR l.user_id = ${userId}::uuid)
    RETURNING c.id`.execute(db);
  if (!r.rows.length) throw new ReaderError(404, "Comment not found.");
  await db.updateTable("community.comment").set({ deleted_at: new Date() }).where("parent_id", "=", commentId).where("deleted_at", "is", null).execute();
}

/** The reviewer turns comments on their review off or on. */
export async function setCommentsOff(userId: string, logId: string, off: boolean) {
  if (!UUID_RE.test(logId)) throw new ReaderError(404, "Review not found.");
  const r = await db
    .updateTable("library.log")
    .set({ comments_off: off })
    .where("id", "=", logId)
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!r.numUpdatedRows) throw new ReaderError(404, "Review not found.");
}

// ── saved shelves ────────────────────────────────────────────────────────

export async function setShelfSaved(userId: string, shelfId: string, on: boolean): Promise<number> {
  if (!UUID_RE.test(shelfId)) throw new ReaderError(404, "Shelf not found.");
  const r = await sql<{ owner_id: string }>`
    SELECT s.owner_id FROM social.shelf s
    WHERE s.id = ${shelfId} AND s.deleted_at IS NULL AND s.is_public AND social.can_view(${userId}::uuid, s.owner_id)
      AND NOT EXISTS (SELECT 1 FROM social.block b WHERE (b.blocker_id = s.owner_id AND b.blocked_id = ${userId}::uuid)
                                                    OR (b.blocker_id = ${userId}::uuid AND b.blocked_id = s.owner_id))`.execute(db);
  const shelf = r.rows[0];
  if (!shelf) throw new ReaderError(404, "Shelf not found.");
  if (shelf.owner_id === userId) throw new ReaderError(400, "This is your own shelf.");
  await db.transaction().execute(async (trx) => {
    if (on) {
      const added = await trx.insertInto("social.shelf_save").values({ user_id: userId, shelf_id: shelfId }).onConflict((oc) => oc.doNothing()).returning("shelf_id").executeTakeFirst();
      if (added)
        await trx
          .insertInto("ops.notification")
          .values({ user_id: shelf.owner_id, kind: "shelf_saved", actor_id: userId, object_id: shelfId })
          .onConflict((oc) => oc.columns(["user_id", "actor_id", "object_id"]).where("kind", "=", "shelf_saved").doNothing())
          .execute();
    } else {
      await trx.deleteFrom("social.shelf_save").where("user_id", "=", userId).where("shelf_id", "=", shelfId).execute();
    }
  });
  const n = await db.selectFrom("social.shelf").select("save_count").where("id", "=", shelfId).executeTakeFirst();
  return n?.save_count ?? 0;
}

export async function mySavedShelves(userId: string): Promise<string[]> {
  const rows = await db
    .selectFrom("social.shelf_save as v")
    .innerJoin("social.shelf as s", "s.id", "v.shelf_id")
    .select("v.shelf_id")
    .where("v.user_id", "=", userId)
    .where("s.deleted_at", "is", null)
    .orderBy("v.saved_at", "desc")
    .execute();
  return rows.map((r) => r.shelf_id);
}

// ── notifications ────────────────────────────────────────────────────────

export async function unreadCount(userId: string): Promise<number> {
  const r = await db
    .selectFrom("ops.notification")
    .select((eb) => eb.fn.countAll<number>().as("n"))
    .where("user_id", "=", userId)
    .where("read_at", "is", null)
    .executeTakeFirst();
  return Number(r?.n ?? 0);
}

/** My newest notifications (blocked readers left out), with the book a review is about. */
export async function notifications(userId: string): Promise<Notification[]> {
  const rows = await sql<{ id: string; kind: NotificationKind; handle: string | null; name: string | null; object_id: string | null; work_id: string | null; series_id: string | null; series: string | null; created_at: Date; read_at: Date | null; page_type: "person" | "publisher" | null; page: string | null; page_slug: string | null }>`
    SELECT n.id, n.kind, pg.type AS page_type, pg.name AS page, (SELECT s.slug FROM catalog.slug s WHERE s.entity_type = pg.type AND s.entity_id = pg.id AND s.is_primary LIMIT 1) AS page_slug, u.handle, u.display_name AS name, n.object_id, l.work_id, l.series_id, s.title AS series, n.created_at, n.read_at
    FROM ops.notification n
    LEFT JOIN identity.app_user u ON u.id = n.actor_id
    LEFT JOIN library.review_ref l ON l.id = n.object_id AND n.kind IN ('heart', 'comment', 'reply')
    LEFT JOIN catalog.series s ON s.id = l.series_id
    LEFT JOIN community.author_post pp ON pp.id = n.object_id AND n.kind = 'publisher_post'
    LEFT JOIN LATERAL (
      SELECT 'publisher' AS type, b.id, coalesce(b.name_bn, b.name_en) AS name FROM catalog.publisher b
        WHERE n.kind IN ('publisher_post', 'team_invite', 'team_role', 'page_removed') AND b.id = coalesce(pp.publisher_id, n.object_id)
      UNION ALL SELECT 'person', a.id, coalesce(a.name_bn, a.name_rom) FROM catalog.person a WHERE n.kind = 'page_removed' AND a.id = n.object_id
      LIMIT 1) pg ON true
    WHERE n.user_id = ${userId}
      AND (n.actor_id IS NULL OR NOT EXISTS (SELECT 1 FROM social.block b
            WHERE (b.blocker_id = n.actor_id AND b.blocked_id = ${userId}::uuid) OR (b.blocker_id = ${userId}::uuid AND b.blocked_id = n.actor_id)))
    ORDER BY n.created_at DESC
    LIMIT 100`.execute(db);
  return rows.rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    handle: r.handle ?? undefined,
    name: r.name ?? r.handle ?? undefined,
    objectId: r.object_id ?? undefined,
    bookId: r.work_id ?? undefined,
    page: r.page_type ? { type: r.page_type, name: r.page ?? "", slug: r.page_slug } : undefined,
    series: r.series_id ? { id: r.series_id, title: r.series ?? "" } : undefined,
    created: new Date(r.created_at).getTime(),
    read: !!r.read_at,
  }));
}

export async function markAllRead(userId: string) {
  await db.updateTable("ops.notification").set({ read_at: new Date() }).where("user_id", "=", userId).where("read_at", "is", null).execute();
}
