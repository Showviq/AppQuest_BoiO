import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";
import { secretKey } from "@/server/store/phone";

/**
 * Fixed-window rate limits in identity.ephemeral: one atomic upsert per attempt, shared by every app
 * process and kept across restarts. Keys are hashed (they often contain a phone number).
 */

export type Limit = { max: number; windowMs: number };

const rowKey = (key: string) => `rl:${secretKey(key)}`;

/** Counts this attempt; true when the limit is exceeded. */
export async function limited(key: string, { max, windowMs }: Limit): Promise<boolean> {
  const window = sql`make_interval(secs => ${windowMs / 1000})`;
  const r = await sql<{ n: number }>`
    INSERT INTO identity.ephemeral AS e (key, value, expires_at)
    VALUES (${rowKey(key)}, '{"n":1}', now() + ${window})
    ON CONFLICT (key) DO UPDATE SET
      value = CASE WHEN e.expires_at <= now() THEN '{"n":1}'::jsonb
                   ELSE jsonb_build_object('n', (e.value->>'n')::int + 1) END,
      expires_at = CASE WHEN e.expires_at <= now() THEN now() + ${window} ELSE e.expires_at END
    RETURNING (value->>'n')::int AS n`.execute(db);
  return r.rows[0].n > max;
}

export async function clearLimit(key: string) {
  await db.deleteFrom("identity.ephemeral").where("key", "=", rowKey(key)).execute();
}

/** Caddy (the only way in) sets X-Forwarded-For from the real peer; the app listens on 127.0.0.1. */
export const clientIp = (req: Request) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
