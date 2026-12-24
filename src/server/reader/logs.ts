import "server-only";
import { dayOf } from "@/lib/dates";
import { db } from "@/server/db";
import type { MyLog } from "@/lib/reader-data";
import { fromHalf } from "./library";

const iso = (d: Date | string | null) => (d ? dayOf(d) : "");

/** My readings and reviews, newest first. Saved with their book: library.ts saveBook. */
export async function myLogs(userId: string): Promise<MyLog[]> {
  const rows = await db
    .selectFrom("library.log")
    .selectAll()
    .where("user_id", "=", userId)
    .where("deleted_at", "is", null)
    .orderBy("created_at", "desc")
    .limit(5000)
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
    earlier: r.is_earlier || undefined,
    state: r.state === "finished" ? undefined : (r.state as "reading" | "stopped"),
    startedOn: iso(r.started_on) || undefined,
    stoppedPage: r.stopped_page ?? undefined,
    date: iso(r.finished_on),
    hearts: r.heart_count,
    comments: r.comment_count,
    commentsOff: r.comments_off || undefined,
    created: new Date(r.created_at).getTime(),
  }));
}
