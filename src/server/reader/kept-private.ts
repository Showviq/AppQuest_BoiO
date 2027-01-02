import "server-only";
import { type RawBuilder, sql } from "kysely";

/**
 * Other readers may know of this book in someone's hands: false for a sacred text or a controversial book (lib/book-types.ts
 * `shared`, D-121, D-135), and for one the catalog hides, of which the live site has no record at all.
 * A reader's row can hold the id a book had before it was merged, so the id is followed first.
 */
export const isShared = (work: RawBuilder<unknown>, also = sql`true`) => sql`EXISTS (
  SELECT 1 FROM catalog.work pw WHERE pw.kind_hint IS DISTINCT FROM 'scripture' AND pw.kind_hint IS DISTINCT FROM 'controversial'
    AND pw.visibility IS DISTINCT FROM 'hidden' AND ${also}
    AND pw.id = coalesce((SELECT rd.new_id FROM catalog.redirect rd WHERE rd.entity_type = 'work' AND rd.old_id = ${work}), ${work}))`;

/** May stand in a list for everybody: not a book kept out of Discover one by one (catalog.work.quiet), nor one read in private. */
export const isForAll = (work: RawBuilder<unknown>) => isShared(work, sql`pw.quiet IS NOT TRUE`);
