import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "kysely";
import { limited } from "@/server/auth/rate-limit";
import { db } from "@/server/db";
import { RATE, SHELF_BOOKS_MAX, SHELF_DESCRIPTION_MAX, SHELF_NAME_MAX, SHELF_NOTE_MAX, SHELF_PHOTO, countChars } from "@/lib/limits";
import { type CustomShelf, SHELF_COVER_STYLES, SHELF_VIEWS, type ShelfPage, UUID_RE } from "@/lib/reader-data";
import { cleanPicture } from "@/server/picture";
import { isShared } from "./kept-private";
import { ReaderError } from "./library";
import { oneAtATime } from "./lock";
import { themesOf } from "./shelf-themes";

/** Shelves = Letterboxd lists (D-079): ordered, public or private. Any book type can be shelved (D-121). */

const MAX_SHELVES = 100;
/** A full shelf with a note on every book: more than the default JSON limit. */
export const SHELF_JSON_MAX = 600_000;

type PhotoRow = { id: string; photo_key: string | null; photo_version: number };
export const photoUrl = (s: PhotoRow) => (s.photo_key ? `/api/shelves/${s.id}/photo?v=${s.photo_version}` : undefined);

type Row = PhotoRow & {
  name: string;
  description: string | null;
  is_public: boolean;
  color: string;
  cover_work_id: string | null;
  view: string;
  is_numbered: boolean;
  cover_style: string;
  heart_count: number;
  comment_count: number;
  save_count: number;
  hidden_at: Date | string | null;
};

const shape = (s: Row, items: { work_id: string; note: string | null }[]): CustomShelf => ({
  id: s.id,
  name: s.name,
  description: s.description ?? undefined,
  isPublic: s.is_public,
  color: s.color,
  coverBookId: s.cover_work_id ?? undefined,
  bookIds: items.map((i) => i.work_id),
  view: s.view as CustomShelf["view"],
  numbered: s.is_numbered || undefined,
  coverStyle: s.cover_style as CustomShelf["coverStyle"],
  photo: photoUrl(s),
  notes: Object.fromEntries(items.flatMap((i) => (i.note ? [[i.work_id, i.note]] : []))),
  hearts: s.heart_count,
  comments: s.comment_count,
  saves: s.save_count,
  hidden: s.hidden_at ? true : undefined,
});

export async function myShelves(userId: string): Promise<CustomShelf[]> {
  const { rows } = await sql<Row & { books: { work_id: string; note: string | null }[] | null }>`
    SELECT s.*, (SELECT json_agg(json_build_object('work_id', i.work_id, 'note', i.note) ORDER BY i.position) FROM social.shelf_item i WHERE i.shelf_id = s.id) AS books
    FROM social.shelf s WHERE s.owner_id = ${userId} AND s.deleted_at IS NULL ORDER BY s.created_at`.execute(db);
  return rows.map((s) => shape(s, s.books ?? []));
}

/** A shelf by its shared link: public and visible to this viewer, or the viewer's own. */
export async function shelfPage(viewer: string | null, id: string): Promise<ShelfPage> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  const r = await sql<Row & { owner_id: string; handle: string; display_name: string | null; is_demo: boolean; hearted: boolean }>`
    SELECT s.*, u.handle::text AS handle, u.display_name, u.is_demo,
           EXISTS (SELECT 1 FROM social.shelf_heart h WHERE h.shelf_id = s.id AND h.user_id = ${viewer}::uuid) AS hearted
    FROM social.shelf s JOIN identity.app_user u ON u.id = s.owner_id AND u.deleted_at IS NULL
    WHERE s.id = ${id} AND s.deleted_at IS NULL
      AND (s.owner_id = ${viewer}::uuid
           OR (s.is_public AND s.hidden_at IS NULL AND social.can_view(${viewer}::uuid, s.owner_id)))`.execute(db);
  const s = r.rows[0];
  if (!s) throw new ReaderError(404, "Shelf not found.");
  const mine = s.owner_id === viewer;
  const { rows: items } = await sql<{ work_id: string; note: string | null; open: boolean }>`
    SELECT i.work_id, i.note, ${isShared(sql`i.work_id`)} AS open FROM social.shelf_item i WHERE i.shelf_id = ${id}::uuid ORDER BY i.position`.execute(db);
  // Others get neither the sacred texts on it nor a trace of them (its cover book).
  const seen = mine ? items : items.filter((i) => i.open);
  const shelf = shape(s, seen);
  if (!mine && !seen.some((i) => i.work_id === shelf.coverBookId)) shelf.coverBookId = undefined;
  return { shelf, owner: { handle: s.handle, name: s.display_name ?? s.handle, demo: s.is_demo }, mine, hearted: s.hearted };
}

const pick = <T extends string>(list: readonly T[], v: unknown, otherwise: T) => (list.includes(v as T) ? (v as T) : otherwise);

/** Create or replace one of my shelves (the browser sends the whole shelf; its id is a UUID it made). */
export async function putShelf(userId: string, id: string, b: Record<string, unknown>) {
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Shelf id must be a UUID.");
  const name = String(b.name ?? "").trim();
  if (countChars(name) < 1 || countChars(name) > SHELF_NAME_MAX) throw new ReaderError(400, `Name: 1–${SHELF_NAME_MAX} characters.`);
  const description = typeof b.description === "string" && b.description.trim() ? b.description.trim() : null;
  if (description && countChars(description) > SHELF_DESCRIPTION_MAX) throw new ReaderError(400, `Description: at most ${SHELF_DESCRIPTION_MAX} characters.`);
  const color = typeof b.color === "string" && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : "#2e3192";
  const asked = [...new Set(Array.isArray(b.bookIds) ? b.bookIds.map(String) : [])];
  if (asked.length > SHELF_BOOKS_MAX) {
    // Shelves filled under the old limit (500) may still be edited, not grow.
    const has = await db.selectFrom("social.shelf_item").select((eb) => eb.fn.countAll<number>().as("n")).where("shelf_id", "=", id).executeTakeFirst();
    if (asked.length > Number(has?.n ?? 0)) throw new ReaderError(400, `Shelves hold at most ${SHELF_BOOKS_MAX} books.`);
  }
  if (asked.some((x) => !UUID_RE.test(x))) throw new ReaderError(400, "Unknown book.");
  const notesIn = b.notes && typeof b.notes === "object" ? (b.notes as Record<string, unknown>) : {};
  // Merged works are stored under their surviving id (catalog.redirect), once each, order kept.
  const redirects = asked.length
    ? new Map(
        (
          await sql<{ old_id: string; new_id: string }>`
            SELECT old_id::text, new_id::text FROM catalog.redirect WHERE entity_type = 'work' AND old_id = ANY(${asked}::uuid[])`.execute(db)
        ).rows.map((r) => [r.old_id, r.new_id]),
      )
    : new Map<string, string>();
  const items = new Map<string, string | null>();
  for (const x of asked) {
    const note = typeof notesIn[x] === "string" ? (notesIn[x] as string).trim() : "";
    if (countChars(note) > SHELF_NOTE_MAX) throw new ReaderError(400, `Note: at most ${SHELF_NOTE_MAX} characters.`);
    const work = redirects.get(x) ?? x;
    items.set(work, items.get(work) || note || null);
  }
  const coverRaw = typeof b.coverBookId === "string" && UUID_RE.test(b.coverBookId) ? b.coverBookId : null;
  const cover = coverRaw ? (redirects.get(coverRaw) ?? coverRaw) : null;
  const row = {
    name,
    description,
    is_public: b.isPublic !== false,
    color,
    cover_work_id: cover,
    view: pick(SHELF_VIEWS, b.view, "covers"),
    is_numbered: b.numbered === true,
    cover_style: pick(SHELF_COVER_STYLES, b.coverStyle, "collage"),
    updated_at: new Date(),
    themes: await themesOf([...items.keys()]),
  };

  const there = await db.selectFrom("social.shelf").select("id").where("id", "=", id).executeTakeFirst();
  if (!there && (await limited(`shelf-new:${userId}`, RATE.shelvesCreated))) throw new ReaderError(429, "Too many new shelves today. Try again tomorrow.");

  await db.transaction().execute(async (trx) => {
    const owner = await trx.selectFrom("social.shelf").select(["owner_id", "deleted_at"]).where("id", "=", id).forUpdate().executeTakeFirst();
    if (owner && (owner.owner_id !== userId || owner.deleted_at)) throw new ReaderError(404, "Shelf not found.");
    if (!owner) {
      await oneAtATime(trx, `shelf:${userId}`);
      const { n } = await trx
        .selectFrom("social.shelf")
        .select((eb) => eb.fn.countAll<number>().as("n"))
        .where("owner_id", "=", userId)
        .where("deleted_at", "is", null)
        .executeTakeFirstOrThrow();
      if (Number(n) >= MAX_SHELVES) throw new ReaderError(400, `At most ${MAX_SHELVES} shelves.`);
      await trx.insertInto("social.shelf").values({ id, owner_id: userId, ...row }).execute();
      if (row.is_public) await trx.insertInto("social.activity").values({ actor_id: userId, verb: "shelf_created", object_id: id }).execute();
    } else {
      await trx.updateTable("social.shelf").set(row).where("id", "=", id).execute();
    }
    // The browser's order is positions 1, 2, 3 … Only what changed is written, so a book keeps the day it was added
    // ("shelves with this book" shows the last to take it).
    await sql`DELETE FROM social.shelf_item WHERE shelf_id = ${id} AND work_id <> ALL(${[...items.keys()]}::uuid[])`.execute(trx);
    if (items.size)
      await sql`
        INSERT INTO social.shelf_item AS i (shelf_id, work_id, note, position)
        SELECT ${id}::uuid, x.work, x.note, x.n FROM unnest(${[...items.keys()]}::uuid[], ${[...items.values()]}::text[]) WITH ORDINALITY x(work, note, n)
        ON CONFLICT (shelf_id, work_id) DO UPDATE SET note = EXCLUDED.note, position = EXCLUDED.position
        WHERE (i.note, i.position) IS DISTINCT FROM (EXCLUDED.note, EXCLUDED.position)`.execute(trx);
  });
}

export async function removeShelf(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  await db.transaction().execute(async (trx) => {
    const r = await trx.updateTable("social.shelf").set({ deleted_at: new Date() }).where("id", "=", id).where("owner_id", "=", userId).where("deleted_at", "is", null).executeTakeFirst();
    if (!r.numUpdatedRows) throw new ReaderError(404, "Shelf not found.");
    await trx.updateTable("social.activity").set({ deleted_at: new Date() }).where("actor_id", "=", userId).where("object_id", "=", id).where("deleted_at", "is", null).execute();
  });
  await dropPhoto(id);
}

// ── cover photo ──────────────────────────────────────────────────────────
// Beside the profile pictures (.data/avatars): small files the browser already cropped and resized.

const PHOTO_DIR = path.join(process.cwd(), ".data", "shelf-photos");
const EXT = { "image/webp": "webp", "image/jpeg": "jpg" } as const;
export type PhotoType = keyof typeof EXT;

async function dropPhoto(id: string) {
  for (const ext of Object.values(EXT)) await rm(path.join(PHOTO_DIR, `${id}.${ext}`), { force: true });
}

export async function setPhoto(userId: string, id: string, sent: Buffer): Promise<string> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  const mine = await db.selectFrom("social.shelf").select("id").where("id", "=", id).where("owner_id", "=", userId).where("deleted_at", "is", null).executeTakeFirst();
  if (!mine) throw new ReaderError(404, "Shelf not found.");
  const bytes = await cleanPicture(sent, SHELF_PHOTO);
  await mkdir(PHOTO_DIR, { recursive: true });
  const key = `${id}.webp`;
  const tmp = path.join(PHOTO_DIR, `${key}.${randomUUID()}.tmp`);
  await writeFile(tmp, bytes);
  await dropPhoto(id);
  await rename(tmp, path.join(PHOTO_DIR, key));
  const r = await db
    .updateTable("social.shelf")
    .set((eb) => ({ photo_key: key, photo_version: eb("photo_version", "+", 1), cover_style: "photo", updated_at: new Date() }))
    .where("id", "=", id)
    .returning(["id", "photo_key", "photo_version"])
    .executeTakeFirstOrThrow();
  return photoUrl(r)!;
}

export async function removePhoto(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  const r = await db
    .updateTable("social.shelf")
    .set({ photo_key: null, cover_style: "collage", updated_at: new Date() })
    .where("id", "=", id)
    .where("owner_id", "=", userId)
    .where("deleted_at", "is", null)
    .executeTakeFirst();
  if (!r.numUpdatedRows) throw new ReaderError(404, "Shelf not found.");
  await dropPhoto(id);
}

/** The photo's bytes, for a viewer who may see the shelf. */
export async function readPhoto(viewer: string | null, id: string): Promise<{ bytes: Buffer; type: PhotoType; version: number; isPublic: boolean } | null> {
  const page = await shelfPage(viewer, id).catch(() => null);
  if (!page?.shelf.photo) return null;
  const r = await db.selectFrom("social.shelf").select(["photo_key", "photo_version"]).where("id", "=", id).executeTakeFirst();
  if (!r?.photo_key || !/^[0-9a-f-]{36}\.(webp|jpg)$/i.test(r.photo_key)) return null;
  const bytes = await readFile(path.join(PHOTO_DIR, r.photo_key)).catch(() => null);
  return bytes && { bytes, type: r.photo_key.endsWith("webp") ? "image/webp" : "image/jpeg", version: r.photo_version, isPublic: page.shelf.isPublic };
}
