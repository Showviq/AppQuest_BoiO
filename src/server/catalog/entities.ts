// Author and publisher lists with their own search (D-027): read from the real catalog.
// Ranking: how many listed works a person authored / a publisher published (cached, it
// takes ~1 s to count). Search: Bangla or Banglish over every known spelling
// (catalog.alias variants, trigram-indexed), plus a phonetic match for the best-known
// names so "humaiun" still finds হুমায়ূন আহমেদ. Read-only, like db.ts.
import "server-only";
import { NAME, NAME_ALT, catalogVersion, isShort, catalogPool as pool, genreAuthorRank, genreCounts, servingCols, topicAuthorRank } from "./db";
import { GENRES } from "@/lib/genres";
import { latinPhonKey } from "./phon";

export type EntityHit = {
  id: string;
  slug: string | null;
  /** Bangla name when known, else the Latin one. */
  name: string;
  /** The other script, if any. */
  alt: string | null;
  /** Listed works authored (person) or published (publisher). */
  works: number;
  born?: number | null;
  died?: number | null;
  /** Claimed by a verified author or publisher (catalog.owner). */
  verified: boolean;
  /** A person's photo, our stored copy (D-061); only photos that may be shown are in the profile. */
  photo?: string | null;
};
/** Entities per page in the directories. */
const ENTITY_PAGE = 24;
const pagesOf = (total = 0) => Math.max(1, Math.ceil(total / ENTITY_PAGE));
export type EntityPage = { hits: EntityHit[]; hasMore: boolean; total?: number };
type Kind = "person" | "publisher";

/** Counts change with a new snapshot (recounted then, see rank()); the day limit only catches a claim's listing. */
const TTL = 24 * 60 * 60_000;
/** How many of the best-known names also get the phonetic (sound-alike) match. */
const PHON_TOP = 4000;

/** order: everyone with a listed work (search); listed: who the directory shows without a query. */
type Rank = { at: number; ver: string; order: string[]; listed: string[]; works: Map<string, number>; phon: Map<string, string[]> | null };
const g = globalThis as unknown as { entityRank?: Partial<Record<Kind, Promise<Rank>>> };
g.entityRank ??= {};

const RANK_SQL: Record<Kind, string> = {
  person: `SELECT c.person_id AS id, count(DISTINCT e.work_id)::int AS n
           FROM catalog.contribution c JOIN catalog.edition e ON e.id = c.edition_id
           JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed'
           WHERE c.role = 'author' GROUP BY 1 ORDER BY n DESC, 1`,
  publisher: `SELECT e.publisher_id AS id, count(DISTINCT e.work_id)::int AS n
              FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed'
              WHERE e.publisher_id IS NOT NULL GROUP BY 1 ORDER BY n DESC, 1`,
};
/**
 * Publishers with the profile (catalog/sql/009_publisher_profile.sql, docs/catalog/publishers.md "Publishers"): hidden
 * ones nowhere; the directory without a query lists only `listed` ones (5+ listed works, or claimed);
 * search also finds `unlisted` ones (they keep their page).
 */
const PUBLISHER_RANK_SQL = `SELECT e.publisher_id AS id, count(DISTINCT e.work_id)::int AS n,
              bool_or(p.visibility = 'listed'
                      OR EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = p.id)) AS listed
              FROM catalog.edition e JOIN catalog.work w ON w.id = e.work_id AND w.visibility = 'listed'
              JOIN catalog.publisher p ON p.id = e.publisher_id AND p.visibility <> 'hidden'
              GROUP BY 1 ORDER BY n DESC, 1`;

/** Phonetic keys of each word run of a Latin name ("humayun ahmed" → ["hmn", "hmnamt", "amt"…]). */
function phonKeys(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z]+/g) ?? [];
  const keys = new Set<string>();
  for (let i = 0; i < words.length; i++) {
    for (let j = i + 1; j <= Math.min(words.length, i + 3); j++) {
      const k = latinPhonKey(words.slice(i, j).join(" "), 2);
      if (k) keys.add(k);
    }
  }
  return [...keys];
}

async function load(kind: Kind): Promise<Rank> {
  const ver = await catalogVersion();
  const { rows } = await (kind === "publisher"
    ? pool.query<{ id: string; n: number; listed?: boolean }>(PUBLISHER_RANK_SQL).catch(() => pool.query<{ id: string; n: number; listed?: boolean }>(RANK_SQL[kind]))
    : pool.query<{ id: string; n: number; listed?: boolean }>(RANK_SQL[kind]));
  const works = new Map(rows.map((r) => [r.id, r.n]));
  const order = rows.map((r) => r.id);
  const listed = rows.filter((r) => r.listed !== false).map((r) => r.id);
  const top = order.slice(0, PHON_TOP);
  const phon = new Map<string, string[]>();
  try {
    const { rows: al } = await pool.query<{ id: string; norm: string }>(
      `SELECT entity_id::text AS id, norm FROM catalog.alias WHERE entity_type = $1 AND entity_id = ANY($2::uuid[])`,
      [kind, top],
    );
    for (const a of al) for (const k of phonKeys(a.norm)) phon.set(k, [...(phon.get(k) ?? []), a.id]);
  } catch {}
  return { at: Date.now(), ver, order, listed, works, phon };
}

const refreshing: Partial<Record<Kind, boolean>> = {};

function rank(kind: Kind): Promise<Rank> {
  const cur = g.entityRank![kind];
  const fresh = cur && Promise.all([cur, catalogVersion()]).then(([r, v]) => Date.now() - r.at < TTL && r.ver === v);
  const next = async () => {
    const p = load(kind);
    g.entityRank![kind] = p;
    p.catch(() => (g.entityRank![kind] = cur));
    return p;
  };
  if (!cur) return next();
  // Stale: answer with the old ranking at once and recount in the background (~1–8 s on the server), so
  // no visitor waits for it. The previous one stays until the new one is ready.
  return fresh!.then((ok) => {
    if (!ok && !refreshing[kind]) {
      refreshing[kind] = true;
      load(kind)
        .then((r) => (g.entityRank![kind] = Promise.resolve(r)))
        .catch(() => {})
        .finally(() => (refreshing[kind] = false));
    }
    return cur;
  });
}

async function details(kind: Kind, ids: string[], works: Map<string, number>): Promise<EntityHit[]> {
  if (!ids.length) return [];
  await servingCols(); // NAME needs to know whether this build has catalog.person_script
  const sql =
    kind === "person"
      ? `SELECT p.id::text, ${NAME()} AS name, ${NAME_ALT()} AS alt,
                p.born, p.died, p.profile->'photo'->>'copy' AS photo,
                (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'person' AND s.entity_id = p.id AND s.is_primary) AS slug,
                EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'person' AND o.entity_id = p.id) AS verified
         FROM catalog.person p WHERE p.id = ANY($1::uuid[])`
      : `SELECT p.id::text, coalesce(p.name_bn, p.name_en) AS name, CASE WHEN p.name_bn IS NOT NULL THEN p.name_en END AS alt,
                (SELECT slug FROM catalog.slug s WHERE s.entity_type = 'publisher' AND s.entity_id = p.id AND s.is_primary) AS slug,
                EXISTS (SELECT 1 FROM catalog.owner o WHERE o.entity_type = 'publisher' AND o.entity_id = p.id) AS verified
         FROM catalog.publisher p WHERE p.id = ANY($1::uuid[])`;
  const { rows } = await pool.query<Omit<EntityHit, "works">>(sql, [ids]);
  const by = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => {
    const r = by.get(id);
    return r && r.name ? [{ ...r, works: works.get(id) ?? 0 }] : [];
  });
}

/** Authors of one genre. `works` counts their books in it. */
export type GenreAuthors = { genre: string; authors: EntityHit[] };

/** A row of authors for every genre that has enough of them, the genre with most books first. */
export async function authorsByGenre(perGenre = 12): Promise<GenreAuthors[]> {
  const [by, counts] = await Promise.all([genreAuthorRank(), genreCounts()]);
  const rows = GENRES.filter((g) => (by[g.slug]?.length ?? 0) >= 4)
    .sort((a, b) => (counts[b.slug] ?? 0) - (counts[a.slug] ?? 0))
    .map((g) => ({ genre: g.slug, top: by[g.slug].slice(0, perGenre) }));
  const people = new Map((await details("person", [...new Set(rows.flatMap((r) => r.top.map(([id]) => id)))], new Map())).map((p) => [p.id, p]));
  return rows.map((r) => ({ genre: r.genre, authors: r.top.flatMap(([id, works]) => (people.has(id) ? [{ ...people.get(id)!, works }] : [])) }));
}

/** The most read authors of one genre. */
export async function topAuthors(genre: string, limit = 12): Promise<EntityHit[]> {
  const top = ((await genreAuthorRank())[genre] ?? []).slice(0, limit);
  return details("person", top.map(([id]) => id), new Map(top));
}

/** The writers with most books on a topic. */
export async function topicAuthors(slug: string): Promise<EntityHit[]> {
  const top = await topicAuthorRank(slug);
  return details("person", top.map(([id]) => id), new Map(top));
}

/** A numbered page of one genre's authors, most read first; with `q`, those whose name matches, best match first. */
export async function genreAuthorPage(genre: string, q: string, page: number) {
  const works = new Map((await genreAuthorRank())[genre] ?? []);
  const ids = q.trim() ? (await matches("person", q)).filter((id) => works.has(id)) : [...works.keys()];
  const pages = pagesOf(ids.length);
  const n = Math.min(page, pages);
  return { hits: await details("person", ids.slice((n - 1) * ENTITY_PAGE, n * ENTITY_PAGE), works), page: n, pages };
}

/** A numbered directory page; a page past the end gives the last one. */
export async function entityPage(kind: Kind, q: string, page: number) {
  const at = (n: number) => listEntities(kind, { q, offset: (n - 1) * ENTITY_PAGE });
  let n = page;
  let res = await at(n);
  if (n > 1 && !res.hits.length) res = await at((n = pagesOf(res.total)));
  return { hits: res.hits, page: n, pages: pagesOf(res.total) };
}

/**
 * One page of authors (kind "person") or publishers, most works first; with `q`, the best
 * matches for any spelling (Bangla, English, Banglish), well-known names ahead of rare ones.
 */
export async function listEntities(kind: Kind, p: { q?: string; offset?: number; limit?: number }): Promise<EntityPage> {
  const limit = Math.min(Math.max(p.limit ?? ENTITY_PAGE, 1), 60);
  const offset = Math.max(p.offset ?? 0, 0);
  const q = (p.q ?? "").trim().slice(0, 80);
  const r = await rank(kind);

  if (!q) {
    const ids = r.listed.slice(offset, offset + limit);
    return { hits: await details(kind, ids, r.works), hasMore: offset + limit < r.listed.length, total: r.listed.length };
  }

  const ranked = await matches(kind, q);
  const ids = ranked.slice(offset, offset + limit);
  return { hits: await details(kind, ids, r.works), hasMore: offset + limit < ranked.length, total: ranked.length };
}

/** Everyone a name matches, best first. */
async function matches(kind: Kind, asked: string): Promise<string[]> {
  const q = asked.trim().slice(0, 80);
  const r = await rank(kind);
  // Every spelling the catalog knows (alias variants carry Bangla, English and romanized forms).
  const { rows } = await pool.query<{ id: string; s: number }>(
    `WITH q AS (SELECT catalog.norm($2) AS n)
     SELECT a.entity_id::text AS id,
            max(CASE WHEN a.norm = q.n THEN 2 WHEN a.norm LIKE q.n || '%' THEN 1.5 WHEN a.norm LIKE '%' || q.n || '%' THEN 1.2
                     ELSE word_similarity(q.n, a.norm) END) AS s
     FROM catalog.alias a, q
     WHERE a.entity_type = $1 AND ${
       // one or two letters: names with a word starting so, which the trigram index can find
       isShort(q) ? "(a.norm LIKE q.n || '%' OR a.norm LIKE '% ' || q.n || '%')" : "(a.norm LIKE '%' || q.n || '%' OR q.n <% a.norm)"
     }
     GROUP BY 1 ORDER BY s DESC LIMIT 400`,
    [kind, q],
  );
  const score = new Map(rows.map((x) => [x.id, Number(x.s)]));

  // Sound-alike match for the best-known names (Latin queries only).
  const key = latinPhonKey(q, 3);
  if (key && r.phon) {
    for (const [k, ids] of r.phon) {
      if (k === key || (key.length >= 4 && k.startsWith(key))) for (const id of ids) score.set(id, Math.max(score.get(id) ?? 0, k === key ? 1.3 : 1.1));
    }
  }

  return [...score]
    .filter(([id]) => r.works.has(id))
    .map(([id, s]) => ({ id, v: s + 0.35 * Math.log10(1 + (r.works.get(id) ?? 0)) }))
    .sort((a, b) => b.v - a.v)
    .map((x) => x.id);
}
