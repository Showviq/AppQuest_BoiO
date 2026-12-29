import "server-only";
import list from "@/lib/sacred-texts.json";

// Our list of sacred texts (D-121). The catalog makes their pages from the same file (catalog/boio_catalog/sacred.py).

type Said = { bn: string; en: string };
/** Whom the tradition names for it; a text with no such person has none, and its page says nothing. */
export type SacredCredit = Said & { role: "compiler" | "author" };
type SacredText = Said & { id: string; slug: string; faith: string; group: string; about: Said; credit?: SacredCredit };

const TEXTS = list.texts as SacredText[];
const BY_ID = new Map(TEXTS.map((t) => [t.id, t]));
export const sacredText = (id: string) => BY_ID.get(id);

/** Covers are ours, never a shop's picture: a faith's main texts each have their own, the others a plain one in their group's colour. */
export const sacredCover = (t: SacredText) => (t.group === "main" ? `/sacred/${t.slug}.svg` : `/sacred/plain/${t.faith}-${t.group}.svg`);
/** The same in SQL. */
export const sacredCoverSql = (id: string) => `('${JSON.stringify(Object.fromEntries(TEXTS.map((t) => [t.id, sacredCover(t)])))}'::json ->> (${id})::text)`;

/** Its credit as a list card shows it (WorkHit.maker), in SQL. */
export const SACRED_MAKER = (id: string) =>
  `('${JSON.stringify(
    Object.fromEntries(TEXTS.flatMap((t) => (t.credit ? [[t.id, { role: t.credit.role, name: t.credit.bn, alt: t.credit.en }]] : []))),
  ).replaceAll("'", "''")}'::json -> (${id})::text)`;

/** What a page about sacred texts shows, in the list's order; texts the catalog has no page for yet are left out. */
export type SacredShelf<T> = Said & { slug: string; groups: { slug: string; name: Said | null; hits: T[] }[] };
export function byFaith<T extends { work_id: string }>(hits: T[]): SacredShelf<T>[] {
  const at = new Map(hits.map((h) => [h.work_id, h]));
  return list.faiths
    .map((f) => ({
      slug: f.slug,
      bn: f.bn,
      en: f.en,
      groups: (f.groups as ({ slug: string } & Partial<Said>)[])
        .map((g) => ({
          slug: g.slug,
          name: g.bn && g.en ? { bn: g.bn, en: g.en } : null,
          hits: TEXTS.flatMap((t) => (t.faith === f.slug && t.group === g.slug && at.get(t.id)) || []),
        }))
        .filter((g) => g.hits.length),
    }))
    .filter((f) => f.groups.length);
}
