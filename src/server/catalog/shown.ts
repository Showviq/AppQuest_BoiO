import "server-only";
import { sql } from "kysely";

/** The title pages show for `catalog.work w` (D-118): the serving view's, or the work's own before a refresh. */
export const shownTitle = sql<string>`coalesce((SELECT sb.title FROM serving.book_search sb WHERE sb.work_id = w.id), w.title)`;
