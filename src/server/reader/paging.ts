import "server-only";
import { type RawBuilder, sql } from "kysely";
import { ACTIVITY_MAX, ACTIVITY_PAGE } from "@/lib/activity";
import { UUID_RE } from "@/lib/reader-data";

/**
 * Pages by cursor ("continue after this row"), never by OFFSET ("skip 10,000 rows"): page 500 costs what page 1
 * costs, and nothing repeats or goes missing when someone posts meanwhile.
 *
 * A cursor is "<microseconds>_<id>". PostgreSQL keeps microseconds and a JavaScript Date only milliseconds: with
 * a Date, rows of the same millisecond would come twice or never.
 */

export type Placed = { id: string; us: string };

export const pageSize = (limit: number) => Math.min(ACTIVITY_MAX, Math.max(1, Math.trunc(limit) || ACTIVITY_PAGE));

/** A time column as whole microseconds, for a cursor. */
export const micros = (at: RawBuilder<unknown>) => sql<string>`(extract(epoch FROM ${at}) * 1000000)::bigint::text`;
/** Back again: a value to compare the column itself with, so its index can be used. */
export const moment = (us: string) => sql`('epoch'::timestamptz + ${us}::bigint * interval '1 microsecond')`;
export const ms = (us: string) => Math.floor(Number(us) / 1000);

const US = /^\d{1,16}$/;
export const isMicros = (x: string | undefined): x is string => !!x && US.test(x) && Number(x) < 4e15;

/** Null = the first page, also for a cursor nobody was given. */
export function readCursor(x: string | null): { at: RawBuilder<unknown>; id: string } | null {
  const [us, id] = (x ?? "").split("_");
  return isMicros(us) && id && UUID_RE.test(id) ? { at: moment(us), id } : null;
}

/** SQL to end a query with: after the cursor, newest first, one more than a page. Given its time and id columns. */
export type Newest = (at: RawBuilder<unknown>, id: RawBuilder<unknown>) => RawBuilder<unknown>;

/** `rows` were asked for with one more than the page holds: that one says whether there is a next page. */
export function cut<T extends Placed>(rows: T[], n: number): { page: T[]; next: string | null } {
  const page = rows.slice(0, n);
  const last = page.at(-1);
  return { page, next: rows.length > n && last ? `${last.us}_${last.id}` : null };
}
