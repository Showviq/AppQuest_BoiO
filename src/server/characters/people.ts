import "server-only";
import { sql } from "kysely";
import { CHARACTERS, type CastPerson, type PersonHit, type PersonSocial, type Place, findCharacters, getCharacter } from "@/lib/characters";
import { AUTHORS_EN, servingCols } from "@/server/catalog/db";
import { db } from "@/server/db";
import { ReaderError } from "@/server/reader/error";
import { changeCharacter, characterSocial, charactersIn, charactersOfSeries, homesOf, kept, setHeart } from ".";

/**
 * More characters (D-108): everyone else worth remembering in a well-known book or series. A name, a line, a
 * place; no page of their own. They are rows (db/characters, `npm run db:characters`) and a page asks for its
 * few, so ten thousand of them cost what two hundred do.
 */

type Row = { id: string; bn: string; en: string; line_bn: string; line_en: string };
const person = (r: Row): CastPerson => ({ id: r.id, bn: r.bn, en: r.en, line: [r.line_en, r.line_bn] });
const at = (type: Place["type"], id: string) => `${type}:${id}`;

/** Every book and series with characters, of either kind, the most read first. It changes with a catalog build or a new batch. */
const places = kept(10 * 60_000, async () => {
  const homes = CHARACTERS.flatMap((c) => homesOf(c.id));
  await servingCols(); // for AUTHORS_EN
  const { rows } = await sql<Place & { rom: string | null }>`
    WITH home AS (SELECT * FROM unnest(${homes.map((h) => h.type)}::text[], ${homes.map((h) => h.id)}::uuid[]) AS h(entity_type, id)),
    at AS (SELECT entity_type, entity_id FROM library.book_character_in
           UNION SELECT h.entity_type, coalesce((SELECT new_id FROM catalog.redirect r WHERE r.entity_type = h.entity_type AND r.old_id = h.id LIMIT 1), h.id) FROM home h)
    SELECT 'work' AS type, b.work_id::text AS id, b.title, b.title_rom AS rom, b.authors AS author, ${sql.raw(AUTHORS_EN())} AS "authorAlt", b.popularity::float8 AS pop,
           (SELECT s.slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = b.work_id AND s.is_primary LIMIT 1) AS slug
    FROM at JOIN serving.book_search b ON at.entity_type = 'work' AND b.work_id = at.entity_id AND b.visibility = 'listed'
    UNION ALL
    SELECT 'series', s.id::text, s.title, s.title_rom, top.authors, top.authors_en, top.pop,
           (SELECT g.slug FROM catalog.slug g WHERE g.entity_type = 'series' AND g.entity_id = s.id AND g.is_primary LIMIT 1)
    FROM at JOIN catalog.series s ON at.entity_type = 'series' AND s.id = at.entity_id
    JOIN LATERAL (SELECT b.authors, ${sql.raw(AUTHORS_EN())} AS authors_en, sum(b.popularity) OVER ()::float8 AS pop FROM catalog.series_entry e JOIN serving.book_search b ON b.work_id = e.work_id AND b.visibility = 'listed'
                  WHERE e.series_id = s.id ORDER BY b.popularity DESC LIMIT 1) top ON true
    ORDER BY pop DESC NULLS LAST, title`.execute(db);
  return new Map(rows.map(({ type, id, title, author, authorAlt, slug, rom }) => [at(type, id), { place: { type, id, title, author, authorAlt, slug } satisfies Place, words: plain(`${title} ${rom ?? ""} ${author ?? ""} ${authorAlt ?? ""}`) }]));
});

/** Who else is in this book, or in this series. */
export async function peopleIn(type: Place["type"], id: string): Promise<CastPerson[]> {
  const { rows } = await sql<Row>`
    SELECT c.id, c.bn, c.en, c.line_bn, c.line_en FROM library.book_character_in i JOIN library.book_character c ON c.id = i.character_id
    WHERE i.entity_type = ${type} AND i.entity_id = ${id}::uuid ORDER BY i.pos`.execute(db);
  return rows.map(person);
}

/** As `names` is stored: one form of each letter, no invisible joiners. */
const plain = (q: string) => q.normalize("NFC").replace(/[\u200c\u200d|]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
/** A name, or a word in it, that starts so. */
const starts = (q: string) => {
  const x = q.replace(/[\\%_]/g, "\\$&");
  return sql`(names LIKE ${`%|${x}%`} OR names LIKE ${`% ${x}%`})`;
};

/** People by name, each with the book or series they are best known from; a whole name first, then the most read. */
export async function findPeople(input: string, limit = 3): Promise<PersonHit[]> {
  const q = plain(input);
  if (q.length < 2) return [];
  const [{ rows }, all] = await Promise.all([
    sql<Row & { whole: boolean; at: string[] }>`
      SELECT c.id, c.bn, c.en, c.line_bn, c.line_en, strpos(c.names, ${`|${q}|`}) > 0 AS whole,
             ARRAY(SELECT i.entity_type || ':' || i.entity_id FROM library.book_character_in i WHERE i.character_id = c.id) AS at
      FROM library.book_character c WHERE ${starts(q)} ORDER BY whole DESC, c.id LIMIT 60`.execute(db),
    places(),
  ]);
  const rank = new Map([...all.keys()].map((k, i) => [k, i]));
  return rows
    .flatMap((r) => {
      const best = r.at.filter((k) => rank.has(k)).sort((a, b) => rank.get(a)! - rank.get(b)!)[0];
      return best ? [{ hit: { ...person(r), place: all.get(best)!.place }, whole: r.whole, rank: rank.get(best)! }] : [];
    })
    .sort((a, b) => Number(b.whole) - Number(a.whole) || a.rank - b.rank)
    .slice(0, limit)
    .map((x) => x.hit);
}

/** Those with a page of their own, in this book or series. */
const castAt = (p: Place) => (p.type === "series" ? charactersOfSeries(p.id) : charactersIn(p.id));

const PLACES_PER_PAGE = 12;
/** One page of books and series with everyone in them: all of them, or those a name, title or writer leads to. */
export async function peoplePage(input: string, page: number) {
  const all = await places();
  const q = plain(input);
  let keys = [...all.keys()];
  if (q) {
    const { rows } = await sql<{ at: string }>`
      SELECT DISTINCT i.entity_type || ':' || i.entity_id AS at FROM library.book_character c JOIN library.book_character_in i ON i.character_id = c.id
      WHERE ${starts(q)}`.execute(db);
    const named = new Set(rows.map((r) => r.at));
    const mains = new Set<string>(findCharacters(input).map((c) => c.id));
    if (mains.size) for (const k of keys) if ((await castAt(all.get(k)!.place)).some((id) => mains.has(id))) named.add(k);
    keys = keys.filter((k) => named.has(k) || all.get(k)!.words.includes(q));
  }
  const pages = Math.max(1, Math.ceil(keys.length / PLACES_PER_PAGE));
  const now = Math.min(Math.max(1, page), pages);
  const shown = keys.slice((now - 1) * PLACES_PER_PAGE, now * PLACES_PER_PAGE);
  const { rows } = await sql<Row & { at: string }>`
    SELECT x.at, c.id, c.bn, c.en, c.line_bn, c.line_en FROM unnest(${shown}::text[]) AS x(at)
    JOIN library.book_character_in i ON i.entity_type = split_part(x.at, ':', 1) AND i.entity_id = split_part(x.at, ':', 2)::uuid
    JOIN library.book_character c ON c.id = i.character_id ORDER BY i.pos`.execute(db);
  const by = Map.groupBy(rows, (r) => r.at);
  const list = shown.map(async (k) => ({ place: all.get(k)!.place, cast: await castAt(all.get(k)!.place), people: (by.get(k) ?? []).map(person) }));
  return { page: now, pages, list: await Promise.all(list) };
}

/** Hearts, and every book or series they are in. */
async function personSocial(viewer: string | null, id: string): Promise<PersonSocial> {
  const [{ rows }, all] = await Promise.all([
    sql<{ hearts: number; hearted: boolean; at: string[] }>`
      SELECT (SELECT count(*)::int FROM library.character_heart h WHERE h.character_id = c.id) AS hearts,
             EXISTS (SELECT 1 FROM library.character_heart h WHERE h.character_id = c.id AND h.user_id = ${viewer}::uuid) AS hearted,
             ARRAY(SELECT i.entity_type || ':' || i.entity_id FROM library.book_character_in i WHERE i.character_id = c.id) AS at
      FROM library.book_character c WHERE c.id = ${id}`.execute(db),
    places(),
  ]);
  const r = rows[0];
  if (!r) throw new ReaderError(404, "Character not found.");
  return { hearts: r.hearts, hearted: r.hearted, places: r.at.flatMap((k) => all.get(k)?.place ?? []) };
}

/** A character of either kind, by id. */
export const socialOf = (viewer: string | null, id: string) => (getCharacter(id) ? characterSocial(viewer, id) : personSocial(viewer, id));
export async function changeSocial(userId: string, id: string, b: Record<string, unknown>) {
  if (getCharacter(id)) return changeCharacter(userId, id, b);
  const now = await personSocial(userId, id); // 404 before anything is written
  if (typeof b.heart !== "boolean" || b.heart === now.hearted) return now;
  await setHeart(userId, id, b.heart);
  return personSocial(userId, id);
}
