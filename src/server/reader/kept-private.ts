import "server-only";
import { type RawBuilder, sql } from "kysely";

/**
 * Other readers may know of this book in someone's hands: false for a sacred text (lib/book-types.ts `shared`, D-121).
 * A reader's row can hold the id a book had before it was merged, so the id is followed first.
 */
export const isShared = (work: RawBuilder<unknown>) => sql`NOT EXISTS (
  SELECT 1 FROM catalog.work pw WHERE pw.kind_hint = 'scripture'
    AND pw.id = coalesce((SELECT rd.new_id FROM catalog.redirect rd WHERE rd.entity_type = 'work' AND rd.old_id = ${work}), ${work}))`;
