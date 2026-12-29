import "server-only";
import { type RawBuilder, sql } from "kysely";
import type { ActivityPage } from "@/lib/activity";
import { UUID_RE } from "@/lib/reader-data";
import { db } from "@/server/db";
import { cardsOf } from "./feed";
import { isShared } from "./kept-private";

/** Lists of public shelves: most saved, the ones I saved, found by name, and more like the one I am looking at. */

const LIST = 30;

/** A public shelf with books in it that this viewer may see. The bare conditions are those of the shelf indexes. */
const visible = (viewer: string | null) => sql`
  s.is_public AND s.deleted_at IS NULL AND s.hidden_at IS NULL
  AND EXISTS (SELECT 1 FROM social.shelf_item i WHERE i.shelf_id = s.id AND ${isShared(sql`i.work_id`)})
  AND EXISTS (SELECT 1 FROM identity.app_user u WHERE u.id = s.owner_id AND u.deleted_at IS NULL AND u.handle IS NOT NULL)
  AND social.can_view(${viewer}::uuid, s.owner_id)`;
/** My own shelves have their own page. */
const notMine = (viewer: string | null) => sql`s.owner_id IS DISTINCT FROM ${viewer}::uuid`;
const MOST_SAVED = sql`s.save_count DESC, s.id`;

async function page(viewer: string | null, query: RawBuilder<{ id: string; created_at: Date }>): Promise<ActivityPage> {
  const { rows } = await query.execute(db);
  return { ...(await cardsOf(viewer, rows.map((r) => ({ kind: "shelf", id: r.id, at: r.created_at.getTime() })), { shelfBooks: false })), next: null };
}

export const popularShelves = (viewer: string | null, limit = LIST) =>
  page(viewer, sql`SELECT s.id, s.created_at FROM social.shelf s WHERE ${visible(viewer)} AND ${notMine(viewer)} ORDER BY ${MOST_SAVED} LIMIT ${Math.min(LIST, limit)}`);

/** Newest save first. A shelf made private since is left out, and comes back when it is public again. */
export const savedShelves = (viewer: string) =>
  page(
    viewer,
    sql`SELECT s.id, s.created_at FROM social.shelf_save v JOIN social.shelf s ON s.id = v.shelf_id
        WHERE v.user_id = ${viewer}::uuid AND ${visible(viewer)} ORDER BY v.saved_at DESC, s.id LIMIT 200`,
  );

/** By name or description, every word somewhere in it. */
export async function findShelves(viewer: string | null, query: string): Promise<ActivityPage> {
  const words = query.normalize("NFC").trim().slice(0, 60).split(/\s+/).filter(Boolean).slice(0, 5);
  if ([...words.join("")].length < 2) return { items: [], people: [], books: [], next: null };
  // Written as in the index shelf_search. Fewer than three letters only match where a word starts, which the index can still find.
  const text = sql`(s.name || ' ' || coalesce(s.description, ''))`;
  const has = (w: string) => {
    const like = w.replace(/[\\%_]/g, "\\$&");
    return [...w].length < 3 ? sql`(${text} ILIKE ${`${like}%`} OR ${text} ILIKE ${`% ${like}%`})` : sql`${text} ILIKE ${`%${like}%`}`;
  };
  return page(viewer, sql`SELECT s.id, s.created_at FROM social.shelf s WHERE ${sql.join(words.map(has), sql` AND `)} AND ${visible(viewer)} AND ${notMine(viewer)} ORDER BY ${MOST_SAVED} LIMIT ${LIST}`);
}

const MORE = 6;
/** Under a shelf: others by the same reader, else the most saved. */
export async function moreShelves(viewer: string | null, id: string): Promise<ActivityPage> {
  if (!UUID_RE.test(id)) return { items: [], people: [], books: [], next: null };
  const same = await page(
    viewer,
    sql`SELECT s.id, s.created_at FROM social.shelf s WHERE s.owner_id = (SELECT o.owner_id FROM social.shelf o WHERE o.id = ${id}::uuid) AND s.id <> ${id}::uuid AND ${visible(viewer)} ORDER BY ${MOST_SAVED} LIMIT ${MORE}`,
  );
  if (same.items.length) return same;
  const top = await popularShelves(viewer, MORE + 1);
  return { ...top, items: top.items.filter((i) => i.id !== id).slice(0, MORE) };
}
