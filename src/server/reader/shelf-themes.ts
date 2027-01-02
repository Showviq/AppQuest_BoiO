import "server-only";
import { sql } from "kysely";
import { genresOfSubjects } from "@/lib/genres";
import { topicTheme, topicsOfSubjects } from "@/lib/topics";
import { db } from "@/server/db";

const MAX_THEMES = 5;

/**
 * What a shelf is about, most common first: the genres and the topics (lib/topics.ts) at least two of its books share, and no fewer than three in
 * ten of them. Sacred texts don't count: others are not told they are there (D-121).
 */
export async function themesOf(works: string[]): Promise<string[]> {
  if (!works.length) return [];
  const { rows } = await sql<{ subjects: string[] | null }>`
    SELECT b.subjects FROM serving.book_search b
    WHERE b.work_id = ANY(${works}::uuid[]) AND b.kind_hint IS DISTINCT FROM 'scripture' AND b.kind_hint IS DISTINCT FROM 'controversial'`.execute(db);
  const of = rows.map((r) => r.subjects ?? []);
  return [...commonThemes(of.map((s) => genresOfSubjects(s).map((g) => g.slug))), ...commonThemes(of.map((s) => topicsOfSubjects(s).map((x) => topicTheme(x.slug))))];
}

/** `books`: the themes of each book. */
function commonThemes(books: string[][]): string[] {
  const count = new Map<string, number>();
  for (const b of books) for (const x of new Set(b)) count.set(x, (count.get(x) ?? 0) + 1);
  const enough = Math.max(Math.min(2, books.length), books.length * 0.3);
  return [...count]
    .filter(([, n]) => n >= enough)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_THEMES)
    .map(([x]) => x);
}
