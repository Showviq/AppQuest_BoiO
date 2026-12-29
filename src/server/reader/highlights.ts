import "server-only";
import { db } from "@/server/db";
import { HIGHLIGHT_MAX_CHARS, HIGHLIGHT_MAX_WORDS, HIGHLIGHT_NOTE_MAX, HIGHLIGHTS_PER_BOOK, RATE, highlightTextOk } from "@/lib/limits";
import { UUID_RE, type MyHighlight } from "@/lib/reader-data";
import { ReaderError, canonicalWork } from "./library";
import { sql } from "kysely";

/**
 * Highlights (D-027, D-040): short passages, public (default) or private, the same limits as the app
 * (src/lib/limits.ts) checked here and by the table. Public ones reach other readers through the
 * reader snapshot, subject to account privacy and blocks.
 */

const shape = (r: {
  id: string;
  work_id: string;
  page: number | null;
  body: string;
  note: string | null;
  has_spoiler: boolean;
  source: string;
  visibility: string;
  heart_count: number;
  created_at: Date;
}): MyHighlight => ({
  id: r.id,
  handle: "me",
  bookId: r.work_id,
  page: r.page ?? undefined,
  text: r.body,
  note: r.note ?? undefined,
  spoiler: r.has_spoiler,
  source: r.source === "scan" ? "scan" : "typed",
  visibility: r.visibility === "private" ? "private" : "public",
  created: new Date(r.created_at).getTime(),
  hearts: r.heart_count,
});

export async function myHighlights(userId: string): Promise<MyHighlight[]> {
  const rows = await db
    .selectFrom("library.highlight")
    .select(["id", "work_id", "page", "body", "note", "has_spoiler", "source", "visibility", "heart_count", "created_at"])
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .orderBy("created_at", "desc")
    .limit(2000)
    .execute();
  return rows.map(shape);
}

/** Create (new id) or edit (my existing id) a highlight. */
export async function putHighlight(userId: string, id: string, b: Record<string, unknown>) {
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Highlight id must be a UUID.");
  const text = typeof b.text === "string" ? b.text.trim() : "";
  const note = typeof b.note === "string" && b.note.trim() ? b.note.trim() : null;
  if (!highlightTextOk(text)) throw new ReaderError(400, `Keep it short: ${HIGHLIGHT_MAX_CHARS} characters and ${HIGHLIGHT_MAX_WORDS} words at most.`);
  if (note && note.length > HIGHLIGHT_NOTE_MAX) throw new ReaderError(400, `Note: ${HIGHLIGHT_NOTE_MAX} characters at most.`);
  const page = b.page == null || b.page === "" ? null : Number(b.page);
  if (page !== null && !(Number.isInteger(page) && page >= 1 && page <= 100_000)) throw new ReaderError(400, "Page must be a positive number.");
  const visibility = b.visibility === "private" ? "private" : "public";
  const row = { page, body: text, note, has_spoiler: b.spoiler === true, visibility, updated_at: new Date() };

  const existing = await db.selectFrom("library.highlight").select(["user_id", "deleted_at"]).where("id", "=", id).executeTakeFirst();
  if (existing) {
    if (existing.user_id !== userId || existing.deleted_at) throw new ReaderError(404, "Highlight not found.");
    await db.updateTable("library.highlight").set(row).where("id", "=", id).execute();
    return;
  }
  const found = await canonicalWork(String(b.bookId ?? ""));
  if (!found) throw new ReaderError(404, "Book not found.");
  if (!found.caps.highlight) throw new ReaderError(400, "This kind of book has no highlights.");
  const counts = await sql<{ book: number; hour: number }>`
    SELECT count(*) FILTER (WHERE work_id = ${found.id} AND deleted_at IS NULL)::int AS book,
           -- deleted ones count toward the hour, so delete-and-add can't get round the limit
           count(*) FILTER (WHERE created_at > now() - make_interval(secs => ${RATE.highlights.windowMs / 1000}))::int AS hour
    FROM library.highlight WHERE user_id = ${userId}`.execute(db);
  const c = counts.rows[0];
  if (c.book >= HIGHLIGHTS_PER_BOOK) throw new ReaderError(400, `At most ${HIGHLIGHTS_PER_BOOK} highlights per book.`);
  if (c.hour >= RATE.highlights.max) throw new ReaderError(429, "Too many highlights this hour. Try again later.");
  await db
    .insertInto("library.highlight")
    .values({ id, user_id: userId, work_id: found.id, source: b.source === "scan" ? "scan" : "typed", ...row })
    .onConflict((oc) => oc.column("id").doNothing())
    .execute();
}

export async function removeHighlight(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Highlight not found.");
  const r = await db
    .updateTable("library.highlight")
    .set({ deleted_at: new Date() })
    .where("id", "=", id)
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!r.numUpdatedRows) throw new ReaderError(404, "Highlight not found.");
}

/** Heart or unheart someone's public highlight. Returns the new count. */
export async function setHighlightHeart(userId: string, id: string, on: boolean): Promise<number> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Highlight not found.");
  const r = await sql<{ user_id: string }>`
    SELECT h.user_id FROM library.highlight h
    WHERE h.id = ${id} AND h.deleted_at IS NULL AND h.hidden_at IS NULL AND h.visibility = 'public'
      AND social.can_view(${userId}::uuid, h.user_id)
      AND NOT EXISTS (SELECT 1 FROM social.block b WHERE (b.blocker_id = h.user_id AND b.blocked_id = ${userId}::uuid)
                                                    OR (b.blocker_id = ${userId}::uuid AND b.blocked_id = h.user_id))`.execute(db);
  const h = r.rows[0];
  if (!h) throw new ReaderError(404, "Highlight not found.");
  if (h.user_id === userId) throw new ReaderError(400, "You can't heart your own highlight.");
  await db.transaction().execute(async (trx) => {
    if (on) {
      const added = await trx.insertInto("library.highlight_heart").values({ user_id: userId, highlight_id: id }).onConflict((oc) => oc.doNothing()).returning("highlight_id").executeTakeFirst();
      if (added)
        await trx
          .insertInto("ops.notification")
          .values({ user_id: h.user_id, kind: "highlight_heart", actor_id: userId, object_id: id })
          .onConflict((oc) => oc.columns(["user_id", "actor_id", "object_id"]).where("kind", "=", "highlight_heart").doNothing())
          .execute();
    } else {
      await trx.deleteFrom("library.highlight_heart").where("user_id", "=", userId).where("highlight_id", "=", id).execute();
    }
  });
  const n = await db.selectFrom("library.highlight").select("heart_count").where("id", "=", id).executeTakeFirst();
  return n?.heart_count ?? 0;
}

export async function myHighlightHearts(userId: string): Promise<string[]> {
  const rows = await db.selectFrom("library.highlight_heart").select("highlight_id").where("user_id", "=", userId).orderBy("created_at", "desc").limit(2000).execute();
  return rows.map((r) => r.highlight_id);
}
