import "server-only";
import { type Transaction, sql } from "kysely";
import type { DB } from "@/server/db-types";

/**
 * One at a time for this key until the transaction ends. For "count, then add": without it two requests in the same
 * moment both see room for one more.
 */
export const oneAtATime = (trx: Transaction<DB>, key: string) => sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(trx);
