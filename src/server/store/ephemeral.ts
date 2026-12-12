import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";

/**
 * Short-lived state in identity.ephemeral (UNLOGGED): survives a restart, works with several app
 * processes. Expired rows are ignored on read and pruned now and then.
 */

export async function getEphemeral<T>(key: string): Promise<T | undefined> {
  const r = await db.selectFrom("identity.ephemeral").select("value").where("key", "=", key).where("expires_at", ">", sql<Date>`now()`).executeTakeFirst();
  return r?.value as T | undefined;
}

export async function putEphemeral(key: string, value: unknown, ttlMs: number) {
  const expires = new Date(Date.now() + ttlMs);
  const json = JSON.stringify(value);
  await db
    .insertInto("identity.ephemeral")
    .values({ key, value: json, expires_at: expires })
    .onConflict((oc) => oc.column("key").doUpdateSet({ value: json, expires_at: expires }))
    .execute();
  if (Math.random() < 0.02) await db.deleteFrom("identity.ephemeral").where("expires_at", "<", sql<Date>`now()`).execute();
}

export async function deleteEphemeral(key: string) {
  await db.deleteFrom("identity.ephemeral").where("key", "=", key).execute();
}
