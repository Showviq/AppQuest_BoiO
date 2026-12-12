import "server-only";
import { db } from "@/server/db";
import { type CustomShelf, UUID_RE } from "@/lib/reader-data";
import { sql } from "kysely";
import { ReaderError } from "./library";

/** Shelves = Letterboxd lists (D-018): ordered, public or private. Any book type can be shelved (D-031). */

const MAX_BOOKS = 500;
const MAX_SHELVES = 100;

export async function myShelves(userId: string): Promise<CustomShelf[]> {
  const [shelves, items] = await Promise.all([
    db.selectFrom("social.shelf").selectAll().where("owner_id", "=", userId).where("deleted_at", "is", null).orderBy("created_at").execute(),
    db
      .selectFrom("social.shelf_item as i")
      .innerJoin("social.shelf as s", "s.id", "i.shelf_id")
      .select(["i.shelf_id", "i.work_id"])
      .where("s.owner_id", "=", userId)
      .where("s.deleted_at", "is", null)
      .orderBy("i.position")
      .execute(),
  ]);
  const books = new Map<string, string[]>();
  for (const i of items) (books.get(i.shelf_id) ?? books.set(i.shelf_id, []).get(i.shelf_id)!).push(i.work_id);
  return shelves.map((s) => ({
    id: s.id,
    name: s.name,
    description: s.description ?? undefined,
    isPublic: s.is_public,
    color: s.color,
    coverBookId: s.cover_work_id ?? undefined,
    bookIds: books.get(s.id) ?? [],
  }));
}

/** Create or replace one of my shelves (the browser sends the whole shelf; its id is a UUID it made). */
export async function putShelf(userId: string, id: string, b: Record<string, unknown>) {
  if (!UUID_RE.test(id)) throw new ReaderError(400, "Shelf id must be a UUID.");
  const name = String(b.name ?? "").trim();
  if (name.length < 1 || name.length > 60) throw new ReaderError(400, "Name: 1–60 characters.");
  const description = typeof b.description === "string" && b.description.trim() ? b.description.trim() : null;
  if (description && description.length > 300) throw new ReaderError(400, "Description: at most 300 characters.");
  const color = typeof b.color === "string" && /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : "#2e3192";
  const bookIds = [...new Set(Array.isArray(b.bookIds) ? b.bookIds.map(String) : [])];
  if (bookIds.length > MAX_BOOKS) throw new ReaderError(400, `A shelf holds at most ${MAX_BOOKS} books.`);
  if (bookIds.some((x) => !UUID_RE.test(x))) throw new ReaderError(400, "Unknown book.");
  // Merged works are stored under their surviving id (catalog.redirect), once each, order kept.
  const redirects = bookIds.length
    ? new Map(
        (
          await sql<{ old_id: string; new_id: string }>`
            SELECT old_id::text, new_id::text FROM catalog.redirect WHERE entity_type = 'work' AND old_id = ANY(${bookIds}::uuid[])`.execute(db)
        ).rows.map((r) => [r.old_id, r.new_id]),
      )
    : new Map<string, string>();
  bookIds.splice(0, bookIds.length, ...new Set(bookIds.map((x) => redirects.get(x) ?? x)));
  const coverRaw = typeof b.coverBookId === "string" && UUID_RE.test(b.coverBookId) ? b.coverBookId : null;
  const cover = coverRaw ? (redirects.get(coverRaw) ?? coverRaw) : null;
  const row = { name, description, is_public: b.isPublic !== false, color, cover_work_id: cover, updated_at: new Date() };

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
    if (bookIds.length) {
      await trx
        .insertInto("social.shelf_item")
        .values(bookIds.map((work_id, i) => ({ shelf_id: id, work_id, position: String(i + 1) })))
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
}
