import "server-only";
import { sql } from "kysely";
import { db } from "@/server/db";
import { NEW_ACCOUNT } from "@/lib/limits";
import { isVideoId } from "@/lib/youtube";
import { ReaderError } from "./error";

/** A YouTube video on a review (D-082): an id, never a link, and not from new accounts (docs/app/safety.md). */

/** The id in a request: null = no video. Anything else that isn't an id is refused, without repeating it. */
export function videoIdOf(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (!isVideoId(v)) throw new ReaderError(400, "That is not a YouTube video.");
  return v;
}

/** Past the new-account limits of docs/app/safety.md: old enough, with some books in the library. */
export async function settledAccount(userId: string) {
  const r = await sql<{ ok: boolean }>`
    SELECT u.created_at <= now() - make_interval(days => ${NEW_ACCOUNT.days})
       AND (SELECT count(*) FROM library.entry e WHERE e.user_id = u.id AND (e.status IS NOT NULL OR e.is_owned)) >= ${NEW_ACCOUNT.books} AS ok
    FROM identity.app_user u WHERE u.id = ${userId}`.execute(db);
  return Boolean(r.rows[0]?.ok);
}

export async function mayAddVideo(userId: string) {
  if (!(await settledAccount(userId)))
    throw new ReaderError(403, `You can add videos once your account is ${NEW_ACCOUNT.days} days old and has ${NEW_ACCOUNT.books} books in your library.`);
}
