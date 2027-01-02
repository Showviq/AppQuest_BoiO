import "server-only";
import { type Transaction, sql } from "kysely";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { type BookCaps, bookType, capsOf } from "@/lib/book-types";
import { DIARY_LINES_MAX, DIARY_NOTE_MAX, DIARY_NOTES_MAX, DIARY_PAGES_MAX, RATE, REVIEW_MAX } from "@/lib/limits";
import { limited } from "@/server/auth/rate-limit";
import { type Entry, type EntryStatus, UUID_RE } from "@/lib/reader-data";
import { ReaderError } from "./error";
import { oneAtATime } from "./lock";
import { mayAddVideo, videoIdOf } from "./video";

export { ReaderError };

/**
 * My library: one library.entry per book, its readings and review (library.log), daily lines and notes
 * (docs/app/reading.md). The rules are lib/reading.ts, run in the browser; this module checks what
 * they produced, stores it and keeps Activity in step.
 */

const STATUS_TO_DB: Record<EntryStatus, string | null> = { want: "want", reading: "reading", read: "read", dnf: "not_finished", none: null };
const STATUS_FROM_DB: Record<string, EntryStatus> = { want: "want", reading: "reading", read: "read", not_finished: "dnf" };

/** Rating 0.5–5 in half steps ↔ 1–10 in the database. */
const toHalf = (r: number | undefined | null) => (r ? Math.round(r * 2) : null);
export const fromHalf = (r: number | null | undefined) => (r ? r / 2 : undefined);

const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : undefined);
const dateOrNull = (n: unknown) => (typeof n === "number" && n > 1e12 && n < 4e12 ? new Date(n) : null);

/**
 * The surviving id of a work (a catalog load may merge it into another: catalog.redirect) and what
 * readers may do with it (D-121). null = no such listed work. Rows are always stored under this id.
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

/** A hidden book is nobody's to add (D-135). Who had it before keeps it, in private, and may change or remove it. */
async function workOrThrow(userId: string, workId: string) {
  const w = (await canonicalWork(workId)) ?? (await keptHidden(userId, [workId])).map((id) => ({ id, caps: capsOf("private") }))[0];
  if (!w) throw new ReaderError(404, "Book not found.");
  return w;
}

/** Those of these books that the catalog hides and this reader has. A release carries no hidden book, so on the live site it is one that is missing. */
export async function keptHidden(userId: string, works: string[]): Promise<string[]> {
  const ids = works.filter((w) => UUID_RE.test(w));
  if (!ids.length) return [];
  const { rows } = await sql<{ id: string }>`
    SELECT x.id FROM unnest(${ids}::uuid[]) AS x(id) LEFT JOIN catalog.work w ON w.id = x.id WHERE (w.id IS NULL OR w.visibility = 'hidden') AND (
      EXISTS (SELECT 1 FROM library.entry e WHERE e.user_id = ${userId}::uuid AND e.work_id = x.id)
      OR EXISTS (SELECT 1 FROM library.log l WHERE l.user_id = ${userId}::uuid AND l.work_id = x.id AND l.deleted_at IS NULL))`.execute(db);
  return rows.map((r) => r.id);
}

export async function myLibrary(userId: string): Promise<Record<string, Entry>> {
  const entries = await db.selectFrom("library.entry").selectAll().where("user_id", "=", userId).execute();
  // Daily lines and private notes in one answer: `body` says which.
  const { rows: diary } = await sql<{ id: string; work_id: string; at: Date; pages: number; minutes: number; body: string | null; page: number | null }>`
    SELECT id, work_id, read_at AS at, pages, minutes, NULL AS body, NULL::int AS page FROM library.reading_session WHERE user_id = ${userId}
    UNION ALL SELECT id, work_id, created_at, 0, 0, body, page FROM library.note WHERE user_id = ${userId} ORDER BY at`.execute(db);
  const out: Record<string, Entry> = {};
  for (const e of entries) {
    out[e.work_id] = {
      shelf: e.status ? STATUS_FROM_DB[e.status] : "none",
      page: e.current_page,
      rating: fromHalf(e.rating),
      readBefore: e.read_before || undefined,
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
  for (const d of diary) {
    const e = (out[d.work_id] ??= blank());
    if (d.body === null) (e.sessions ??= []).push({ id: d.id, date: ms(d.at)!, pages: d.pages, minutes: d.minutes });
    else (e.notes ??= []).push({ id: d.id, date: ms(d.at)!, text: d.body, page: d.page ?? undefined });
  }
  return out;
}

type Row = Record<string, unknown>;
const list = (v: unknown, what: string): Row[] => {
  if (v === undefined) return [];
  // A device copy moving into an account comes in one save; nobody has this many lines on a book.
  if (!Array.isArray(v) || v.length > 1000) throw new ReaderError(400, `${what}: too many.`);
  return v.filter((x): x is Row => !!x && typeof x === "object");
};
const ids = (v: unknown) => (Array.isArray(v) ? v.slice(0, 1000).filter((x): x is string => typeof x === "string" && UUID_RE.test(x)) : []);
const idOf = (r: Row) => {
  if (typeof r.id !== "string" || !UUID_RE.test(r.id)) throw new ReaderError(400, "Each line needs an id (UUID).");
  return r.id;
};
const whole = (v: unknown, max: number, what: string) => {
  const n = Number(v ?? 0);
  if (!Number.isInteger(n) || n < 0 || n > max) throw new ReaderError(400, `${what} must be a whole number.`);
  return n;
};
const halfStars = (v: unknown) => {
  const n = v == null || v === 0 ? null : Number(v);
  if (n !== null && !(n >= 0.5 && n <= 5 && Number.isInteger(n * 2))) throw new ReaderError(400, "Rating: 0.5 to 5 in half stars.");
  return n;
};
const soon = () => Date.now() + 86_400_000;
const day = (v: unknown) => {
  if (v == null || v === "") return null;
  const at = typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? Date.parse(v) : NaN;
  // 31 February parses as 3 March: the day must come back as it was written.
  if (typeof v !== "string" || Number.isNaN(at) || new Date(at).toISOString().slice(0, 10) !== v) throw new ReaderError(400, "Dates: YYYY-MM-DD.");
  if (at > soon()) throw new ReaderError(400, "That date is in the future.");
  return v;
};

/**
 * Save what changed about one book of mine (lib/reading.ts `difference`): its entry (null = it left my
 * library), readings with their review, daily lines and notes, and the ids of those that went. The
 * browser makes the ids, so a retry is harmless and Undo can bring the same rows back.
 */
export async function saveBook(userId: string, workId: string, input: Row) {
  const { id: work, caps } = await workOrThrow(userId, workId);
  const logs = list(input.logs, "Readings").map((l) => readLog(l, caps));
  const sessions = list(input.sessions, "Diary").map((s) => {
    const at = dateOrNull(s.date) ?? new Date();
    if (at.getTime() > soon()) throw new ReaderError(400, "That date is in the future.");
    return { id: idOf(s), read_at: at, pages: whole(s.pages, DIARY_PAGES_MAX, "Pages"), minutes: whole(s.minutes, 1440, "Minutes") };
  });
  const notes = list(input.notes, "Notes").map((n) => {
    const body = String(n.text ?? "").trim();
    if (!body || body.length > DIARY_NOTE_MAX) throw new ReaderError(400, `Note: 1–${DIARY_NOTE_MAX} characters.`);
    return { id: idOf(n), body, page: n.page == null ? null : whole(n.page, 100000, "Page"), created_at: dateOrNull(n.date) ?? new Date() };
  });
  if (!caps.log && (sessions.length || logs.some((l) => l.state !== "finished" || l.started_on))) throw new ReaderError(400, "This kind of book can only be shelved.");
  const e = input.entry === undefined || input.entry === null ? input.entry : readEntry(input.entry as Row);
  const gone = (input.gone ?? {}) as Row;
  const goneLogs = ids(gone.logs);

  // A new or changed video is checked against the new-account rule; taking one off never is.
  const videos = logs.filter((l) => l.video_id);
  if (videos.length) {
    const had = await db.selectFrom("library.log").select("video_id").where("user_id", "=", userId).where("id", "in", videos.map((l) => l.id)).execute();
    if (videos.some((l) => !had.some((h) => h.video_id === l.video_id))) await mayAddVideo(userId);
  }

  const written = logs.filter((l) => l.review).map((l) => l.id);
  if (written.length) {
    const old = await db.selectFrom("library.log").select("id").where("user_id", "=", userId).where("id", "in", written).where("review", "is not", null).execute();
    for (let i = old.length; i < written.length; i++) if (await limited(`review:${userId}`, RATE.reviews)) throw new ReaderError(429, "Too many reviews this hour. Try again later.");
  }

  await db.transaction().execute(async (trx) => {
    if (e === null) await trx.deleteFrom("library.entry").where("user_id", "=", userId).where("work_id", "=", work).execute();
    else if (e) await putEntry(trx, userId, work, e, caps);

    const mine = { user_id: userId, work_id: work };
    if (goneLogs.length) {
      await trx.updateTable("library.log").set({ deleted_at: new Date() }).where("user_id", "=", userId).where("id", "in", goneLogs).where("deleted_at", "is", null).execute();
      await trx.updateTable("social.activity").set({ deleted_at: new Date() }).where("actor_id", "=", userId).where("object_id", "in", goneLogs).where("deleted_at", "is", null).execute();
    }
    for (const l of logs) await putLog(trx, userId, work, l, caps);
    for (const [table, rows, out, max] of [
      ["library.reading_session", sessions, ids(gone.sessions), DIARY_LINES_MAX],
      ["library.note", notes, ids(gone.notes), DIARY_NOTES_MAX],
    ] as const) {
      if (out.length) await trx.deleteFrom(table).where("user_id", "=", userId).where("id", "in", out).execute();
      for (const row of rows) {
        const { id, ...rest } = row;
        const r = await trx
          .insertInto(table)
          .values({ id, ...mine, ...rest } as never)
          .onConflict((oc) => oc.column("id").doUpdateSet(rest as never).where(sql.ref(`${table}.user_id`), "=", userId))
          .returning("id")
          .executeTakeFirst();
        if (!r) throw new ReaderError(404, "Not found.");
      }
      if (rows.length) {
        const n = await trx.selectFrom(table).select((eb) => eb.fn.countAll().as("n")).where("user_id", "=", userId).executeTakeFirst();
        if (Number(n?.n ?? 0) > max) throw new ReaderError(409, "Your diary is full.");
      }
    }
    // One rating per book: my readings show the book's.
    if (e || logs.length)
      await sql`UPDATE library.log l SET rating = e.rating FROM library.entry e
        WHERE e.user_id = ${userId} AND e.work_id = ${work} AND l.user_id = e.user_id AND l.work_id = e.work_id
          AND l.deleted_at IS NULL AND NOT l.is_earlier AND l.rating IS DISTINCT FROM e.rating`.execute(trx);
  });
}

function readEntry(input: Row) {
  const shelf = String(input.shelf ?? "none") as EntryStatus;
  if (!Object.hasOwn(STATUS_TO_DB, shelf)) throw new ReaderError(400, "Unknown status.");
  const rating = halfStars(input.rating);
  const copyPages = input.pages == null ? null : Number(input.pages);
  if (copyPages !== null && !(Number.isInteger(copyPages) && copyPages >= 1 && copyPages <= 100000)) throw new ReaderError(400, "Pages in your copy: 1 to 100,000.");
  return {
    favourite: input.favourite === true,
    row: {
      status: STATUS_TO_DB[shelf],
      current_page: whole(input.page, 100000, "Page"),
      rating: toHalf(rating),
      read_before: input.readBefore === true,
      is_owned: input.owned === true,
      for_sale: input.forSale === true,
      edition_id: typeof input.editionId === "string" && UUID_RE.test(input.editionId) ? input.editionId : null,
      copy_pages: copyPages,
      last_progress_at: dateOrNull(input.progressAt),
      auto_not_finished_at: dateOrNull(input.autoNotFinishedAt),
      updated_at: new Date(),
    },
  };
}

/**
 * A book's type can change after readers used it (docs/catalog/types.md "Book types"). The browser sends the whole entry,
 * so what the type no longer allows is refused only when it is new: what was stored stays, and the rest still saves.
 */
async function putEntry(trx: Transaction<DB>, userId: string, work: string, e: ReturnType<typeof readEntry>, caps: BookCaps) {
  const prev = await trx.selectFrom("library.entry").select(["status", "rating", "favourite_pos"]).where("user_id", "=", userId).where("work_id", "=", work).forUpdate().executeTakeFirst();
  if (!caps.log && e.row.status && e.row.status !== prev?.status) throw new ReaderError(400, "This kind of book can only be shelved.");
  if (!caps.rate) {
    if (e.row.rating !== null && e.row.rating !== (prev?.rating ?? null)) throw new ReaderError(400, "This kind of book can't be rated.");
    e.row.rating = prev?.rating ?? null;
  }
  // Favourite 10: keep the slot, or take the first free one (none free: stays off).
  let favourite_pos: number | null = null;
  if (e.favourite) {
    favourite_pos = prev?.favourite_pos ?? null;
    if (favourite_pos == null) {
      await oneAtATime(trx, `favourites:${userId}`);
      const used = new Set(
        (await trx.selectFrom("library.entry").select("favourite_pos").where("user_id", "=", userId).where("favourite_pos", "is not", null).execute()).map((r) => r.favourite_pos),
      );
      favourite_pos = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((p) => !used.has(p)) ?? null;
    }
  }
  const row = { ...e.row, favourite_pos };
  await trx
    .insertInto("library.entry")
    .values({ user_id: userId, work_id: work, ...row })
    .onConflict((oc) => oc.columns(["user_id", "work_id"]).doUpdateSet(row))
    .execute();
  const was = prev?.status ?? null;
  if (row.status === was) return;
  // A stray tap leaves nothing in the feed: the status it set is gone, so is its line.
  if (was === "want" || was === "reading")
    await sql`UPDATE social.activity SET deleted_at = now() WHERE actor_id = ${userId} AND work_id = ${work} AND verb = ${was === "want" ? "want" : "started"}
      AND deleted_at IS NULL AND created_at > now() - interval '10 minutes'`.execute(trx);
  if (caps.shared && (row.status === "want" || row.status === "reading"))
    await trx.insertInto("social.activity").values({ actor_id: userId, verb: row.status === "want" ? "want" : "started", work_id: work }).execute();
}

function readLog(l: Row, caps: BookCaps) {
  const review = typeof l.review === "string" && l.review.trim() ? l.review.trim() : null;
  if (review && review.length > REVIEW_MAX) throw new ReaderError(400, `Review: at most ${REVIEW_MAX} characters.`);
  if (!review && !caps.log) throw new ReaderError(400, "This kind of book can only be shelved.");
  const rating = halfStars(l.rating);
  const videoId = videoIdOf(l.videoId);
  if (videoId && !review) throw new ReaderError(400, "Write a line of review to go with the video.");
  const editionRating = l.editionRating == null ? null : Number(l.editionRating);
  if (editionRating !== null && !(Number.isInteger(editionRating) && editionRating >= 1 && editionRating <= 5)) throw new ReaderError(400, "Edition rating: 1 to 5.");
  if (l.state !== undefined && l.state !== "reading" && l.state !== "stopped") throw new ReaderError(400, "Unknown state.");
  const state = l.state ?? "finished";
  const ended = state === "reading" ? null : day(l.date);
  const started = day(l.startedOn);
  if (started && ended && started > ended) throw new ReaderError(400, "It can't end before it started.");
  return {
    id: idOf(l),
    rating: toHalf(rating),
    review,
    has_spoiler: l.spoiler === true && !!review,
    video_id: videoId,
    is_reread: l.reread === true,
    is_earlier: l.earlier === true && !!review,
    edition_id: typeof l.editionId === "string" && UUID_RE.test(l.editionId) ? l.editionId : null,
    edition_rating: editionRating,
    state,
    started_on: started,
    finished_on: ended,
    stopped_page: state === "stopped" && l.stoppedPage != null ? whole(l.stoppedPage, 100000, "Page") : null,
  };
}

/**
 * Lines in social.activity: today only "want" is shown from there (feed.ts). "reviewed", "logged", "started" and
 * "shelf_created" are kept because what wasn't written down can't be shown later.
 */

/** What other readers see of a reading: a review, or a finish with its day. */
const shows = (l: { review: string | null; state: string; finished_on: unknown }) => (l.review ? "reviewed" : l.state === "finished" && l.finished_on ? "logged" : null);

async function putLog(trx: Transaction<DB>, userId: string, work: string, l: ReturnType<typeof readLog>, caps: BookCaps) {
  const was = await trx.selectFrom("library.log").select(["user_id", "work_id", "rating", "review", "state", "finished_on", "deleted_at"]).where("id", "=", l.id).forUpdate().executeTakeFirst();
  if (was && (was.user_id !== userId || was.work_id !== work)) throw new ReaderError(404, "Not found.");
  // A review from before the book's type changed may stay as it is or go; nothing new is written (putEntry has the why).
  if (l.review && !caps.review && l.review !== was?.review) throw new ReaderError(400, "This kind of book can't be reviewed.");
  if (!caps.rate) l.rating = was?.rating ?? null;
  if (l.review && !l.is_earlier) {
    const other = await trx
      .selectFrom("library.log").select("id")
      .where("user_id", "=", userId).where("work_id", "=", work).where("id", "<>", l.id)
      .where("review", "is not", null).where("deleted_at", "is", null).where("is_earlier", "=", false)
      .executeTakeFirst();
    // Written on another device meanwhile: the screen reloads and shows it.
    if (other) throw new ReaderError(409, "You already have a review of this book. Edit that one.");
  }
  const { id, ...row } = l;
  const before = was && !was.deleted_at ? shows(was) : null;
  const now = shows(l);
  // "2h ago" counts from when it became something to see, not from the first page.
  const posted = was && now && now !== before && !was.deleted_at ? { created_at: new Date() } : {};
  await trx
    .insertInto("library.log")
    .values({ id, user_id: userId, work_id: work, ...row })
    .onConflict((oc) => oc.column("id").doUpdateSet({ ...row, ...posted, updated_at: new Date(), deleted_at: null }))
    .execute();
  if (now === before) return;
  await trx.updateTable("social.activity").set({ deleted_at: new Date() }).where("actor_id", "=", userId).where("object_id", "=", id).where("deleted_at", "is", null).execute();
  if (!now || !caps.shared) return;
  // Undo brings the line back instead of adding a second.
  const back = await sql`UPDATE social.activity SET deleted_at = NULL WHERE id = (
      SELECT id FROM social.activity WHERE actor_id = ${userId} AND object_id = ${id} AND verb = ${now} ORDER BY created_at DESC LIMIT 1) RETURNING id`.execute(trx);
  if (!back.rows.length) await trx.insertInto("social.activity").values({ actor_id: userId, verb: now, work_id: work, object_id: id }).execute();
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
