import "server-only";
import { sql } from "kysely";
import type { Match } from "@/lib/character-quiz";
import { type CastPerson, type ReaderCharacters, getCharacter } from "@/lib/characters";
import { db } from "@/server/db";
import { ReaderError } from "@/server/reader/error";
import { cardOf, match } from "./match";

/** Which character a reader is (their latest quiz) and the characters they love, for the profile (D-110). */

/** The answers are worked out here, so nobody can save a character the quiz did not give, and then forgotten. */
export async function saveWhich(userId: string, answers: unknown): Promise<Match> {
  const found = typeof answers === "string" ? match(answers) : null;
  if (!found) throw new ReaderError(400, "Answer every question.");
  await sql`INSERT INTO library.which_character (user_id, character_id, traits) VALUES (${userId}::uuid, ${found.id}, ${found.shared}::text[])
    ON CONFLICT (user_id) DO UPDATE SET character_id = excluded.character_id, traits = excluded.traits, taken_at = now()`.execute(db);
  return found;
}

/** My card from last time. */
export async function myCard(userId: string): Promise<Match | null> {
  const row = await db.selectFrom("library.which_character").select(["character_id", "traits"]).where("user_id", "=", userId).executeTakeFirst();
  return row ? cardOf(row.character_id, row.traits) : null;
}

/** A profile shows this many; nobody scrolls further in a row. */
const LOVED = 60;

/** Nothing for a reader the viewer may not see: a private account, or a block. */
export async function readerCharacters(viewer: string | null, handle: string): Promise<ReaderCharacters> {
  const nothing: ReaderCharacters = { which: null, loved: [], people: [] };
  const h = handle.trim().toLowerCase();
  if (!/^[a-z0-9_.]{3,30}$/.test(h)) return nothing;
  const them = (
    await sql<{ id: string; which: string | null }>`
      SELECT u.id, (SELECT w.character_id FROM library.which_character w WHERE w.user_id = u.id) AS which
      FROM identity.app_user u WHERE u.handle = ${h} AND u.deleted_at IS NULL AND social.can_view(${viewer}::uuid, u.id)`.execute(db)
  ).rows[0];
  if (!them) return nothing;
  const { rows } = await sql<{ id: string; bn: string | null; en: string; line_bn: string; line_en: string }>`
    SELECT h.character_id AS id, c.bn, c.en, c.line_bn, c.line_en
    FROM library.character_heart h LEFT JOIN library.book_character c ON c.id = h.character_id
    WHERE h.user_id = ${them.id}::uuid ORDER BY h.created_at DESC LIMIT ${LOVED}`.execute(db);
  const people = rows.flatMap((r): CastPerson[] => (r.bn === null || getCharacter(r.id) ? [] : [{ id: r.id, bn: r.bn, en: r.en, line: [r.line_en, r.line_bn] }]));
  return { which: getCharacter(them.which ?? "")?.id ?? null, loved: rows.flatMap((r) => getCharacter(r.id)?.id ?? []), people };
}
