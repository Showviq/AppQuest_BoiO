import "server-only";
import { sql } from "kysely";
import { CHARACTERS, type CastBook, type CastIndex, type CharacterId, type CharacterSocial, type CharacterText, type Place, TRAITS_PER_READER, type TraitId, getCharacter, shortId } from "@/lib/characters";
import { AUTHORS_EN, servingCols } from "@/server/catalog/db";
import { db } from "@/server/db";
import { ReaderError } from "@/server/reader/error";
import { CAST, TIES } from "./cast";

/**
 * Characters: who they are is src/lib/characters.ts and ./cast.ts, their books come from the catalog (a whole
 * series, or works named one by one), and what readers do is in library.character_heart and character_trait.
 * Everything many pages ask for is kept in memory here, so a view costs no counting and a page carries little.
 */

/** Runs `load` at most once per `ms`; a failure is not kept. */
export function kept<T>(ms: number, load: () => Promise<T>) {
  let at = 0;
  let value: Promise<T> | undefined;
  return () => {
    if (!value || Date.now() - at > ms) {
      at = Date.now();
      const next = load();
      value = next;
      next.catch(() => value === next && (value = undefined));
    }
    return value;
  };
}

type Books = Record<CharacterId, CastBook[]>;
/** The series they are in all of. */
const seriesOf = (id: CharacterId) => [CAST[id].series ?? [], CAST[id].more ?? []].flat();

/** Every character's listed books, in series order, merged ids followed. It changes with a catalog build. */
const castBooks = kept(10 * 60_000, async (): Promise<Books> => {
  // Characters who share a series share its rows: it is asked for once.
  const series = [...new Set(CHARACTERS.flatMap((c) => seriesOf(c.id)))];
  const works = [...new Set(CHARACTERS.flatMap((c) => CAST[c.id].works ?? []))];
  await servingCols(); // AUTHORS_EN needs to know whether this build has the names in English letters
  const { rows } = await sql<CastBook & { asked: string }>`
    WITH asked AS (
      SELECT s::text AS asked, se.work_id, se.sort_key::float8 AS ord, se.is_collection AS collection FROM unnest(${series}::uuid[]) s
      JOIN catalog.series_entry se ON se.series_id = coalesce((SELECT new_id FROM catalog.redirect WHERE entity_type = 'series' AND old_id = s LIMIT 1), s)
      UNION ALL
      SELECT w::text, coalesce((SELECT new_id FROM catalog.redirect WHERE entity_type = 'work' AND old_id = w LIMIT 1), w), NULL, false FROM unnest(${works}::uuid[]) w)
    SELECT a.asked, b.work_id::text AS id, b.title, b.authors AS author, ${sql.raw(AUTHORS_EN())} AS "authorAlt", b.cover_url AS cover, a.collection,
           (SELECT s.slug FROM catalog.slug s WHERE s.entity_type = 'work' AND s.entity_id = b.work_id AND s.is_primary LIMIT 1) AS slug
    FROM asked a JOIN serving.book_search b ON b.work_id = a.work_id AND b.visibility = 'listed'
    ORDER BY a.collection, a.ord NULLS LAST, b.title`.execute(db);
  const by = new Map<string, CastBook[]>();
  for (const { asked, ...book } of rows) by.set(asked, [...(by.get(asked) ?? []), book]);
  return Object.fromEntries(
    CHARACTERS.map(({ id }) => {
      const c = CAST[id];
      const inSeries = (c.series && by.get(c.series)) || [];
      const own = [...(c.more ?? []), ...(c.works ?? [])].flatMap((x) => by.get(x) ?? []);
      // Only a series: the very same list, so those who share it can be told apart from the rest (castIndex).
      const all = own.length ? [...new Map([...inSeries, ...own].map((x) => [x.id, x])).values()] : inSeries;
      return [id, all];
    }),
  ) as Books;
});

const inShort = (list: CastBook[]) => {
  const ids = (volumes: boolean) => list.filter((x) => x.collection === volumes).map((x) => shortId(x.id)).join("");
  return { books: ids(false), volumes: ids(true) };
};
/** Who has which books, as small as it goes: see CastIndex. */
export const castIndex = kept(10 * 60_000, async (): Promise<CastIndex> => {
  const books = await castBooks();
  const at = new Map<CastBook[], number>();
  const of: CastIndex["of"] = {};
  for (const { id } of CHARACTERS) {
    if (!at.has(books[id])) at.set(books[id], at.size);
    of[id] = at.get(books[id])!;
  }
  return { lists: [...at.keys()].map(inShort), of };
});

const byWork = kept(10 * 60_000, async () => {
  const map = new Map<string, CharacterId[]>();
  for (const [id, list] of Object.entries(await castBooks())) for (const x of list) map.set(x.id, [...(map.get(x.id) ?? []), id as CharacterId]);
  return map;
});
/** Who is in this book. */
export const charactersIn = async (workId: string): Promise<CharacterId[]> => (await byWork()).get(workId) ?? [];

/** Every series a character belongs to, in all of it or not. */
const homeSeries = (id: CharacterId) => [...new Set([...seriesOf(id), ...(CAST[id].of ? [CAST[id].of] : [])])];
/** The series, or else the book, a character is listed under. */
export const homesOf = (id: CharacterId): Pick<Place, "type" | "id">[] => {
  const series = homeSeries(id);
  return series.length ? series.map((x) => ({ type: "series", id: x })) : [{ type: "work", id: CAST[id].start }];
};
/** Whose series this is; merged ids followed. */
const bySeries = kept(10 * 60_000, async () => {
  const homes = CHARACTERS.flatMap(({ id }) => homeSeries(id).map((series) => ({ c: id, series })));
  const ids = [...new Set(homes.map((x) => x.series))];
  const { rows } = await sql<{ asked: string; id: string }>`
    SELECT s::text AS asked, coalesce((SELECT new_id FROM catalog.redirect WHERE entity_type = 'series' AND old_id = s LIMIT 1), s)::text AS id FROM unnest(${ids}::uuid[]) s`.execute(db);
  const now = new Map(rows.map((r) => [r.asked, r.id]));
  return new Map([...Map.groupBy(homes, (x) => now.get(x.series)!)].map(([id, xs]) => [id, xs.map((x) => x.c)]));
});
export const charactersOfSeries = async (seriesId: string): Promise<CharacterId[]> => (await bySeries()).get(seriesId) ?? [];

/** Books on a character's page; the rest are on the series page. */
const SHOWN = 24;
export async function characterPage(id: CharacterId) {
  const { line, about, traits, series, partial, start } = CAST[id];
  const books = (await castBooks())[id];
  const ties = TIES.flatMap((x): CharacterText["ties"] => (x.a === id ? [{ id: x.b, is: x.toA }] : x.b === id ? [{ id: x.a, is: x.toB }] : []));
  const text: CharacterText = { line, about, traits, ties, series, partial, start };
  // Where to start comes along even if it stands further down.
  return { text, total: books.length, all: inShort(books), books: books.filter((x, i) => i < SHOWN || x.id === start) };
}

/** Hearts of those with a page, a minute old at most: for lists and Home. */
export const heartCounts = kept(60_000, async (): Promise<Record<string, number>> => {
  const rows = await db.selectFrom("library.character_heart").select((eb) => ["character_id", eb.fn.countAll<string>().as("n")]).groupBy("character_id").execute();
  return Object.fromEntries(rows.filter((r) => getCharacter(r.character_id)).map((r) => [r.character_id, Number(r.n)]));
});

/** Fewer characters with hearts than this rank nothing. */
const POPULAR_MIN = 4;
/** The most hearted, for Home; empty until enough have hearts. */
export async function popularCharacters(limit = 10): Promise<{ id: string; hearts: number }[]> {
  const list = Object.entries(await heartCounts())
    .map(([id, hearts]) => ({ id, hearts }))
    .sort((a, b) => b.hearts - a.hearts);
  return list.length < POPULAR_MIN ? [] : list.slice(0, limit);
}

const known = (id: string) => {
  const c = getCharacter(id);
  if (!c) throw new ReaderError(404, "Character not found.");
  return c.id;
};

type Totals = { hearts: number; voters: number; votes: Partial<Record<TraitId, number>> };
const totals = new Map<string, { at: number; value: Promise<Totals> }>();
/** One character's totals, kept 30 seconds; a change drops them, so whoever made it sees it. */
function totalsOf(id: CharacterId): Promise<Totals> {
  const had = totals.get(id);
  if (had && Date.now() - had.at < 30_000) return had.value;
  const value = (async () => {
    const [hearts, votes, voters] = await Promise.all([
      sql<{ n: number }>`SELECT count(*)::int AS n FROM library.character_heart WHERE character_id = ${id}`.execute(db),
      sql<{ trait: TraitId; n: number }>`SELECT trait, count(*)::int AS n FROM library.character_trait WHERE character_id = ${id} GROUP BY trait`.execute(db),
      sql<{ n: number }>`SELECT count(DISTINCT user_id)::int AS n FROM library.character_trait WHERE character_id = ${id}`.execute(db),
    ]);
    return { hearts: hearts.rows[0].n, voters: voters.rows[0].n, votes: Object.fromEntries(votes.rows.map((v) => [v.trait, v.n])) };
  })();
  totals.set(id, { at: Date.now(), value });
  value.catch(() => totals.delete(id));
  return value;
}

/** Hearts, and how readers see the character: the split only once I said how I do. */
export async function characterSocial(viewer: string | null, name: string): Promise<CharacterSocial> {
  const id = known(name);
  const [all, heart, traits] = await Promise.all([
    totalsOf(id),
    viewer ? db.selectFrom("library.character_heart").select("user_id").where("character_id", "=", id).where("user_id", "=", viewer).executeTakeFirst() : undefined,
    viewer ? db.selectFrom("library.character_trait").select("trait").where("character_id", "=", id).where("user_id", "=", viewer).execute() : [],
  ]);
  const mine = traits.map((x) => x.trait as TraitId);
  return { hearts: all.hearts, hearted: !!heart, known: !!viewer, mine, voters: all.voters, votes: mine.length ? all.votes : undefined };
}

export async function setHeart(userId: string, id: string, on: boolean) {
  if (on) await db.insertInto("library.character_heart").values({ user_id: userId, character_id: id }).onConflict((oc) => oc.doNothing()).execute();
  else await db.deleteFrom("library.character_heart").where("user_id", "=", userId).where("character_id", "=", id).execute();
}

/** { heart } and { traits }: whichever the body carries. An empty list takes my traits back. */
export async function changeCharacter(userId: string, name: string, b: Record<string, unknown>): Promise<CharacterSocial> {
  const id = known(name);
  if (typeof b.heart === "boolean") await setHeart(userId, id, b.heart);
  if (Array.isArray(b.traits)) {
    const traits = [...new Set(b.traits)].filter((x): x is TraitId => CAST[id].traits.includes(x as TraitId));
    if (traits.length !== b.traits.length || traits.length > TRAITS_PER_READER) throw new ReaderError(400, `Choose up to ${TRAITS_PER_READER} from the list.`);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom("library.character_trait").where("user_id", "=", userId).where("character_id", "=", id).execute();
      if (traits.length) await trx.insertInto("library.character_trait").values(traits.map((trait) => ({ user_id: userId, character_id: id, trait }))).onConflict((oc) => oc.doNothing()).execute();
    });
  }
  totals.delete(id);
  return characterSocial(userId, id);
}
