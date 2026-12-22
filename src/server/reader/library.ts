import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";
import { type BookCaps, bookType, capsOf } from "@/lib/book-types";
import { type Entry, type EntryStatus, type Note, type Session, UUID_RE } from "@/lib/reader-data";

/**
 * My library: one library.entry per book, plus reading sessions and notes (D-036 chunk B).
 * The browser keeps its own reducer logic (library-store) and sends the resulting entry; this module
 * checks it, stores it and writes Activity when the status changes.
 */

export class ReaderError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const STATUS_TO_DB: Record<EntryStatus, string | null> = { want: "want", reading: "reading", read: "read", dnf: "not_finished", none: null };
const STATUS_FROM_DB: Record<string, EntryStatus> = { want: "want", reading: "reading", read: "read", not_finished: "dnf" };

/** Rating 0.5–5 in half steps ↔ 1–10 in the database. */
export const toHalf = (r: number | undefined | null) => (r ? Math.round(r * 2) : null);
export const fromHalf = (r: number | null | undefined) => (r ? r / 2 : undefined);

const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : undefined);
const dateOrNull = (n: unknown) => (typeof n === "number" && n > 1e12 && n < 4e12 ? new Date(n) : null);

/**
 * The surviving id of a work (a catalog load may merge it into another: catalog.redirect) and what
 * readers may do with it (D-031). null = no such listed work. Rows are always stored under this id.
 */
export async function canonicalWork(workId: string): Promise<{ id: string; caps: BookCaps } | null> {
  if (!UUID_RE.test(workId)) return null;
  const r = await sql<{ id: string; kind_hint: string | null; visibility: string | null }>`
    SELECT w.id, w.kind_hint, w.visibility FROM catalog.work w
    WHERE w.id = coalesce((SELECT new_id FROM catalog.redirect WHERE old_id = ${workId} AND entity_type = 'work' LIMIT 1), ${workId})`
    .execute(db)
    .catch(() =>
      sql<{ id: string; kind_hint: null; visibility: null }>`SELECT id, NULL AS kind_hint, NULL AS visibility FROM catalog.work WHERE id = ${workId}`.execute(db),
    );
  const w = r.rows[0];
  if (!w || w.visibility === "hidden") return null;
  return { id: w.id, caps: capsOf(bookType(w.kind_hint)) };
}

export async function workCaps(workId: string): Promise<BookCaps | null> {
  return (await canonicalWork(workId))?.caps ?? null;
}

async function workOrThrow(workId: string) {
  const w = await canonicalWork(workId);
  if (!w) throw new ReaderError(404, "Book not found.");
  return w;
}

export async function myLibrary(userId: string): Promise<Record<string, Entry>> {
  const [entries, sessions, notes] = await Promise.all([
    db.selectFrom("library.entry").selectAll().where("user_id", "=", userId).execute(),
    db.selectFrom("library.reading_session").select(["work_id", "read_at", "pages", "minutes"]).where("user_id", "=", userId).orderBy("read_at").execute(),
    db.selectFrom("library.note").select(["work_id", "created_at", "body", "page"]).where("user_id", "=", userId).orderBy("created_at").execute(),
  ]);
  const out: Record<string, Entry> = {};
  for (const e of entries) {
    out[e.work_id] = {
      shelf: e.status ? STATUS_FROM_DB[e.status] : "none",
      page: e.current_page,
      rating: fromHalf(e.rating),
      favourite: e.favourite_pos != null || undefined,
      owned: e.is_owned || undefined,
      forSale: e.for_sale || undefined,
      progressAt: ms(e.last_progress_at),
      autoNotFinishedAt: ms(e.auto_not_finished_at),
      editionId: e.edition_id ?? undefined,
      pages: e.copy_pages ?? undefined,
      updated: ms(e.updated_at)!,
    };
  }
  const blank = (): Entry => ({ shelf: "none", page: 0, updated: 0 });
  for (const s of sessions) {
    const e = (out[s.work_id] ??= blank());
    (e.sessions ??= []).push({ date: ms(s.read_at)!, pages: s.pages, minutes: s.minutes });
  }
  for (const n of notes) {
    const e = (out[n.work_id] ??= blank());
    (e.notes ??= []).push({ date: ms(n.created_at)!, text: n.body, page: n.page ?? undefined });
  }
  return out;
}

/** Store the entry the browser computed (status, page, rating, flags). Notes and sessions have their own calls. */
export async function putEntry(userId: string, workId: string, input: Record<string, unknown>) {
  const shelf = String(input.shelf ?? "none") as EntryStatus;
  if (!(shelf in STATUS_TO_DB)) throw new ReaderError(400, "Unknown status.");
  const page = Number(input.page ?? 0);
  if (!Number.isInteger(page) || page < 0 || page > 100000) throw new ReaderError(400, "Page must be a whole number.");
  const rating = input.rating == null || input.rating === 0 ? null : Number(input.rating);
  if (rating !== null && !(rating >= 0.5 && rating <= 5 && Number.isInteger(rating * 2))) throw new ReaderError(400, "Rating: 0.5 to 5 in half stars.");
  const editionId = typeof input.editionId === "string" && UUID_RE.test(input.editionId) ? input.editionId : null;
  const copyPages = input.pages == null ? null : Number(input.pages);
  if (copyPages !== null && !(Number.isInteger(copyPages) && copyPages >= 1 && copyPages <= 100000)) throw new ReaderError(400, "Pages in your copy: 1 to 100,000.");

  const { id: work, caps } = await workOrThrow(workId);
  if (shelf !== "none" && !caps.log) throw new ReaderError(400, "This kind of book can only be shelved.");
  if (rating !== null && !caps.rate) throw new ReaderError(400, "This kind of book can't be rated.");

  const status = STATUS_TO_DB[shelf];
  await db.transaction().execute(async (trx) => {
    const prev = await trx.selectFrom("library.entry").select(["status", "favourite_pos"]).where("user_id", "=", userId).where("work_id", "=", work).forUpdate().executeTakeFirst();
    // Favourite 10: keep the slot, or take the first free one (none free: stays off).
    let favourite_pos: number | null = null;
    if (input.favourite === true) {
      favourite_pos = prev?.favourite_pos ?? null;
      if (favourite_pos == null) {
        const used = new Set(
          (await trx.selectFrom("library.entry").select("favourite_pos").where("user_id", "=", userId).where("favourite_pos", "is not", null).execute()).map((r) => r.favourite_pos),
        );
        favourite_pos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((p) => !used.has(p)) ?? null;
      }
    }
    const row = {
      status,
      current_page: page,
      rating: toHalf(rating),
      favourite_pos,
      is_owned: input.owned === true,
      for_sale: input.forSale === true,
      edition_id: editionId,
      copy_pages: copyPages,
      last_progress_at: dateOrNull(input.progressAt),
      auto_not_finished_at: dateOrNull(input.autoNotFinishedAt),
      updated_at: new Date(),
    };
    await trx
      .insertInto("library.entry")
      .values({ user_id: userId, work_id: work, ...row })
      .onConflict((oc) => oc.columns(["user_id", "work_id"]).doUpdateSet(row))
      .execute();
    if (status !== (prev?.status ?? null) && (status === "want" || status === "reading")) {
      await trx.insertInto("social.activity").values({ actor_id: userId, verb: status === "want" ? "want" : "started", work_id: work }).execute();
    }
  });
}

export async function removeEntry(userId: string, bookId: string) {
  if (!UUID_RE.test(bookId)) throw new ReaderError(404, "Book not found.");
  const workId = (await canonicalWork(bookId))?.id ?? bookId;
  await db.transaction().execute(async (trx) => {
    await trx.deleteFrom("library.entry").where("user_id", "=", userId).where("work_id", "=", workId).execute();
    await trx.deleteFrom("library.reading_session").where("user_id", "=", userId).where("work_id", "=", workId).execute();
    await trx.deleteFrom("library.note").where("user_id", "=", userId).where("work_id", "=", workId).execute();
  });
}

export async function addSession(userId: string, workId: string, s: Partial<Session>) {
  const pages = Number(s.pages ?? 0);
  const minutes = Number(s.minutes ?? 0);
  if (!Number.isInteger(pages) || pages < 0 || pages > 10000 || !Number.isInteger(minutes) || minutes < 0 || minutes > 1440)
    throw new ReaderError(400, "Pages and minutes must be whole numbers.");
  const { id: work, caps } = await workOrThrow(workId);
  if (!caps.log) throw new ReaderError(400, "This kind of book can only be shelved.");
  const at = dateOrNull(s.date) ?? new Date();
  if (at.getTime() > Date.now() + 86_400_000) throw new ReaderError(400, "That date is in the future.");
  await db.insertInto("library.reading_session").values({ user_id: userId, work_id: work, read_at: at, pages, minutes }).execute();
}

export async function addNote(userId: string, workId: string, n: Partial<Note>) {
  const text = String(n.text ?? "").trim();
  if (!text || text.length > 2000) throw new ReaderError(400, "Note: 1–2000 characters.");
  const page = n.page == null ? null : Number(n.page);
  if (page !== null && (!Number.isInteger(page) || page < 0)) throw new ReaderError(400, "Page must be a whole number.");
  const { id: work } = await workOrThrow(workId);
  await db.insertInto("library.note").values({ user_id: userId, work_id: work, body: text, page }).execute();
}

export type WorkStats = { rating: number; ratings: number; hist: number[]; readingNow: number; reviews: number };

/** The book's stored counters (library.work_stats): average, count, half-star histogram, reading now. */
export async function workStats(workId: string): Promise<WorkStats> {
  // Called with the book page's (already canonical) work id.
  const none: WorkStats = { rating: 0, ratings: 0, hist: Array(10).fill(0), readingNow: 0, reviews: 0 };
  if (!UUID_RE.test(workId)) return none;
  const r = await db.selectFrom("library.work_stats").selectAll().where("work_id", "=", workId).executeTakeFirst();
  if (!r) return none;
  const count = r.rating_count;
  return {
    rating: count ? Number(r.rating_sum) / count / 2 : 0,
    ratings: count,
    hist: r.rating_hist.slice(0, 10),
    readingNow: r.reading_now,
    reviews: r.review_count,
  };
}
