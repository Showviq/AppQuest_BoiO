import "server-only";
import { shortAgo, dayOf } from "@/lib/dates";
import { type RawBuilder, type Selectable, sql } from "kysely";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import type { Highlight, Log, PublicShelf } from "@/lib/reader-data";
import { isShared } from "./kept-private";
import { fromHalf } from "./library";
import { photoUrl } from "./shelves";

/** Database rows as the screens draw them: one log, one shelf, one highlight. Lists are built in feed.ts, browse.ts and profile.ts. */

export function logOf(r: Selectable<DB["library.log"]>, handle: string, now: number): Log & { created: number } {
  const created = new Date(r.created_at).getTime();
  return {
    id: r.id,
    handle,
    bookId: r.work_id,
    rating: fromHalf(r.rating),
    review: r.review ?? undefined,
    spoiler: r.has_spoiler || undefined,
    reread: r.is_reread || undefined,
    editionId: r.edition_id ?? undefined,
    editionRating: r.edition_rating ?? undefined,
    date: r.finished_on ? dayOf(r.finished_on) : "",
    state: r.state === "finished" ? undefined : (r.state as Log["state"]),
    stoppedPage: r.stopped_page ?? undefined,
    earlier: r.is_earlier || undefined,
    videoId: r.video_id ?? undefined,
    ago: shortAgo(created, now),
    hearts: r.heart_count,
    comments: r.comment_count,
    commentsOff: r.comments_off || undefined,
    created,
  };
}

/** Shelves with their books in order, as others see them; the caller says whose and which. */
export const shelfRows = () =>
  db
    .selectFrom("social.shelf as s")
    .select(["s.id", "s.owner_id", "s.name", "s.description", "s.save_count", "s.heart_count", "s.color", "s.cover_style", "s.photo_key", "s.photo_version", "s.created_at"])
    .select(sql<string | null>`CASE WHEN ${isShared(sql`s.cover_work_id`)} THEN s.cover_work_id END`.as("cover_work_id"))
    .select((eb) =>
      eb
        .selectFrom("social.shelf_item as i")
        .whereRef("i.shelf_id", "=", "s.id")
        .where(isShared(sql`i.work_id`) as RawBuilder<boolean>)
        .select(sql<string[]>`coalesce(array_agg(i.work_id::text ORDER BY i.position), '{}')`.as("ids"))
        .as("book_ids"),
    );

export const shelfOf = (s: Awaited<ReturnType<ReturnType<typeof shelfRows>["execute"]>>[number], owner: string): PublicShelf => ({
  id: s.id,
  name: s.name,
  owner,
  description: s.description ?? undefined,
  bookIds: (s.book_ids as string[] | null) ?? [],
  saves: s.save_count,
  hearts: s.heart_count,
  color: s.color,
  coverBookId: s.cover_work_id ?? undefined,
  coverStyle: s.cover_style as PublicShelf["coverStyle"],
  photo: photoUrl(s),
  created: new Date(s.created_at).getTime(),
});

export const HIGHLIGHT_COLUMNS = ["id", "user_id", "work_id", "page", "body", "note", "has_spoiler", "source", "heart_count", "created_at"] as const;

export const highlightOf = (h: Pick<Selectable<DB["library.highlight"]>, (typeof HIGHLIGHT_COLUMNS)[number]>, handle: string): Highlight & { hearts: number } => ({
  id: h.id,
  handle,
  bookId: h.work_id,
  page: h.page ?? undefined,
  text: h.body,
  note: h.note ?? undefined,
  spoiler: h.has_spoiler,
  source: h.source === "scan" ? "scan" : "typed",
  visibility: "public",
  created: new Date(h.created_at).getTime(),
  hearts: h.heart_count,
});
