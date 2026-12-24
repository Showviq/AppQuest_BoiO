import "server-only";
import { dayOf } from "@/lib/dates";
import { db } from "@/server/db";
import { type MyLog, UUID_RE } from "@/lib/reader-data";
import { ReaderError, canonicalWork, fromHalf, toHalf } from "./library";
import { mayAddVideo, videoIdOf } from "./video";

/**
 * Logs and reviews (Letterboxd model, D-018): a log is "I read it", a review is a log with text.
 * Writing one also sets the book's current rating and Read status (docs/08 §4) and adds Activity.
 */

const REVIEW_MAX = 5000;
const iso = (d: Date | string | null) => (d ? dayOf(d) : "");

export async function myLogs(userId: string): Promise<MyLog[]> {
  const rows = await db
    .selectFrom("library.log")
    .selectAll()
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .orderBy("created_at", "desc")
    .limit(500)
    .execute();
  return rows.map((r) => ({
    id: r.id,
    bookId: r.work_id,
    rating: fromHalf(r.rating),
    review: r.review ?? undefined,
    spoiler: r.has_spoiler || undefined,
    videoId: r.video_id ?? undefined,
    reread: r.is_reread || undefined,
    editionId: r.edition_id ?? undefined,
    editionRating: r.edition_rating ?? undefined,
    date: iso(r.finished_on ?? r.created_at),
    hearts: r.heart_count,
    comments: r.comment_count,
    commentsOff: r.comments_off || undefined,
    created: new Date(r.created_at).getTime(),
  }));
}

export async function addLog(userId: string, b: Record<string, unknown>): Promise<string> {
  const id = String(b.id ?? "");
  const workId = String(b.bookId ?? "");
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Log id must be a UUID.");
  const rating = b.rating == null || b.rating === 0 ? null : Number(b.rating);
  if (rating !== null && !(rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2))) throw new ReaderError(400, "Rating: 0.5 to 5 in half stars.");
  const review = typeof b.review === "string" && b.review.trim() ? b.review.trim() : null;
  if (review && review.length > REVIEW_MAX) throw new ReaderError(400, `Review: at most ${REVIEW_MAX} characters.`);
  const videoId = videoIdOf(b.videoId);
  if (videoId && !review) throw new ReaderError(400, "Write a line of review to go with the video.");
  const editionRating = b.editionRating == null ? null : Number(b.editionRating);
  if (editionRating !== null && !(Number.isInteger(editionRating) && editionRating >= 1 && editionRating <= 5)) throw new ReaderError(400, "Edition rating: 1 to 5.");
  const finished = typeof b.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : null;
  if (finished && Date.parse(finished) > Date.now() + 86_400_000) throw new ReaderError(400, "That date is in the future.");

  const found = await canonicalWork(workId);
  if (!found) throw new ReaderError(404, "Book not found.");
  const { id: work, caps } = found;
  if (!caps.log && !(caps.review && review)) throw new ReaderError(400, "This kind of book can only be shelved.");
  if (rating !== null && !caps.rate) throw new ReaderError(400, "This kind of book can't be rated.");
  if (review && !caps.review) throw new ReaderError(400, "This kind of book can't be reviewed.");
  if (videoId) await mayAddVideo(userId);

  await db.transaction().execute(async (trx) => {
    const inserted = await trx
      .insertInto("library.log")
      .values({
        id,
        user_id: userId,
        work_id: work,
        rating: toHalf(rating),
        review,
        has_spoiler: b.spoiler === true && !!review,
        video_id: videoId,
        is_reread: b.reread === true,
        edition_id: typeof b.editionId === "string" && UUID_RE.test(b.editionId) ? b.editionId : null,
        edition_rating: editionRating,
        finished_on: finished,
      })
      .onConflict((oc) => oc.column("id").doNothing())
      .returning("id")
      .executeTakeFirst();
    if (!inserted) return; // a retry of the same log
    // The entry follows the newest log: Read, with this rating (only logs that rate change it).
    const entry = { status: "read", ...(rating !== null ? { rating: toHalf(rating) } : {}), updated_at: new Date() };
    if (caps.log) {
      await trx
        .insertInto("library.entry")
        .values({ user_id: userId, work_id: work, ...entry })
        .onConflict((oc) => oc.columns(["user_id", "work_id"]).doUpdateSet(entry))
        .execute();
    }
    await trx.insertInto("social.activity").values({ actor_id: userId, verb: review ? "reviewed" : "logged", work_id: work, object_id: id }).execute();
  });
  return id;
}

export async function removeLog(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Not found.");
  await db.transaction().execute(async (trx) => {
    const r = await trx.updateTable("library.log").set({ deleted_at: new Date() }).where("id", "=", id).where("user_id", "=", userId).where("deleted_at", "is", null).executeTakeFirst();
    if (!r.numUpdatedRows) throw new ReaderError(404, "Not found.");
    await trx.updateTable("social.activity").set({ deleted_at: new Date() }).where("object_id", "=", id).where("actor_id", "=", userId).execute();
  });
}
