import "server-only";
import { type Kysely, sql } from "kysely";
import { db } from "@/server/db";
import type { DB } from "@/server/db-types";
import { subscriberKey } from "./phone";

/**
 * Subscriber notifications (identity.provider_event), kept even when no user matches yet: Applink can
 * notify before /otp/verify has returned and the user is saved. Drops duplicate and out-of-order
 * deliveries. Keys are keyed hashes (./phone.ts); no numbers stored.
 */

const PROVIDER = "applink";
const KEEP_DAYS = 30;

/** Returns false when the event is a duplicate or older than one already recorded. */
export async function recordEvent(subscriberId: string, status: string, timeStamp: string, conn: Kysely<DB> = db): Promise<boolean> {
  const key = subscriberKey(subscriberId);
  const newest = await conn
    .selectFrom("identity.provider_event")
    .select("provider_ts")
    .where("provider", "=", PROVIDER)
    .where("subscriber_key", "=", key)
    .orderBy("received_at", "desc")
    .limit(1)
    .executeTakeFirst();
  // Documented and sample formats differ in length; only compare like with like.
  if (newest && timeStamp && newest.provider_ts.length === timeStamp.length && timeStamp < newest.provider_ts) return false;
  const r = await conn
    .insertInto("identity.provider_event")
    .values({ provider: PROVIDER, subscriber_key: key, status, provider_ts: timeStamp })
    .onConflict((oc) => oc.doNothing())
    .returning("id")
    .executeTakeFirst();
  await conn
    .deleteFrom("identity.provider_event")
    .where("received_at", "<", sql<Date>`now() - make_interval(days => ${KEEP_DAYS})`)
    .execute();
  return r !== undefined;
}

/** Newest status received at or after `since` (ms) for any of these ids (subscriber ids or 8801… numbers). */
export async function statusSince(ids: string[], since: number): Promise<string | undefined> {
  const keys = [...new Set(ids.filter(Boolean).map(subscriberKey))];
  if (!keys.length) return undefined;
  const r = await db
    .selectFrom("identity.provider_event")
    .select("status")
    .where("provider", "=", PROVIDER)
    .where("subscriber_key", "in", keys)
    .where("received_at", ">=", new Date(since))
    .orderBy("received_at", "desc")
    .limit(1)
    .executeTakeFirst();
  return r?.status;
}
