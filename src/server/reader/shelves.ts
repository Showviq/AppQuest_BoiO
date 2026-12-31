import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { sql } from "kysely";
import { db } from "@/server/db";
import { SHELF_BOOKS_MAX, SHELF_DESCRIPTION_MAX, SHELF_NAME_MAX, SHELF_NOTE_MAX, SHELF_PHOTO, countChars } from "@/lib/limits";
import { type CustomShelf, SHELF_COVER_STYLES, SHELF_VIEWS, type ShelfPage, UUID_RE } from "@/lib/reader-data";
import { isShared } from "./kept-private";
import { ReaderError } from "./library";
import { themesOf } from "./shelf-themes";

/** Shelves = Letterboxd lists (D-018, D-079): ordered, public or private. Any book type can be shelved (D-031). */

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
  const [shelves, items] = await Promise.all([
    db.selectFrom("social.shelf").selectAll().where("owner_id", "=", userId).where("deleted_at", "is", null).orderBy("created_at").execute(),
    db
      .selectFrom("social.shelf_item as i")
      .innerJoin("social.shelf as s", "s.id", "i.shelf_id")
      .select(["i.shelf_id", "i.work_id", "i.note"])
      .where("s.owner_id", "=", userId)
      .where("s.deleted_at", "is", null)
      .orderBy("i.position")
      .execute(),
  ]);
  const books = new Map<string, typeof items>();
  for (const i of items) (books.get(i.shelf_id) ?? books.set(i.shelf_id, []).get(i.shelf_id)!).push(i);
  return shelves.map((s) => shape(s, books.get(s.id) ?? []));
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

  await db.transaction().execute(async (trx) => {
    const owner = await trx.selectFrom("social.shelf").select(["owner_id", "deleted_at"]).where("id", "=", id).forUpdate().executeTakeFirst();
    if (owner && (owner.owner_id !== userId || owner.deleted_at)) throw new ReaderError(404, "Shelf not found.");
    if (!owner) {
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
    // Replace the books, keeping the browser's order (positions 1, 2, 3 …).
    await trx.deleteFrom("social.shelf_item").where("shelf_id", "=", id).execute();
    if (items.size) {
      await trx
        .insertInto("social.shelf_item")
        .values([...items].map(([work_id, note], i) => ({ shelf_id: id, work_id, note, position: String(i + 1) })))
        .execute();
    }
  });
}

export async function removeShelf(userId: string, id: string) {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  await db.transaction().execute(async (trx) => {
    const r = await trx.updateTable("social.shelf").set({ deleted_at: new Date() }).where("id", "=", id).where("owner_id", "=", userId).where("deleted_at", "is", null).executeTakeFirst();
    if (!r.numUpdatedRows) throw new ReaderError(404, "Shelf not found.");
    await trx.updateTable("social.activity").set({ deleted_at: new Date() }).where("object_id", "=", id).execute();
  });
  await dropPhoto(id);
}

// ── cover photo ──────────────────────────────────────────────────────────
// Beside the profile pictures (.data/avatars): small files the browser already cropped and resized.

const PHOTO_DIR = path.join(process.cwd(), ".data", "shelf-photos");
const EXT = { "image/webp": "webp", "image/jpeg": "jpg" } as const;
export type PhotoType = keyof typeof EXT;

/** The real type of the bytes, whatever the browser said. */
export function photoType(b: Buffer): PhotoType | null {
  if (b.length > 12 && b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

async function dropPhoto(id: string) {
  for (const ext of Object.values(EXT)) await rm(path.join(PHOTO_DIR, `${id}.${ext}`), { force: true });
}

export async function setPhoto(userId: string, id: string, bytes: Buffer): Promise<string> {
  if (!UUID_RE.test(id)) throw new ReaderError(404, "Shelf not found.");
  const type = photoType(bytes);
  if (!type) throw new ReaderError(415, "WebP or JPEG only.");
  if (bytes.length > SHELF_PHOTO.maxBytes) throw new ReaderError(413, "Picture too large.");
  const mine = await db.selectFrom("social.shelf").select("id").where("id", "=", id).where("owner_id", "=", userId).where("deleted_at", "is", null).executeTakeFirst();
  if (!mine) throw new ReaderError(404, "Shelf not found.");
  await mkdir(PHOTO_DIR, { recursive: true });
  const key = `${id}.${EXT[type]}`;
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
