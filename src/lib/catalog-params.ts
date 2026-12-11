// URL ⇄ list filters for the catalog, shared by pages, the API and the client list.
// Genres (D-028) are Boi-O genre slugs, several joined by commas: /browse?genre=novel,poetry.
// Old links keep working: ?subject=<group key or genre slug> becomes a genre, ?era=classic the
// Classic period.

import { genreOfSubjectParam, getGenre, type Period } from "@/lib/genres";

export type CatalogSort = "relevance" | "popular" | "newest";
export type CatalogFilters = {
  q?: string;
  lang?: string;
  sort?: CatalogSort;
  /** A raw catalog subject (seller category), from the book page's details. */
  subject?: string;
  genre?: string[];
  period?: Period;
  author?: string;
  publisher?: string;
  /** "report": a publisher's reports and documents (catalog/RULES.md "Book types"). */
  type?: "report";
  /** "only": an author's anthologies (catalog/RULES.md "Anthologies"), the "Appears in" list. */
  anthology?: "only";
};

/** Works per page in lists. */
export const PAGE = 20;

const SORTS: CatalogSort[] = ["relevance", "popular", "newest"];
type Raw = Record<string, string | string[] | undefined> | URLSearchParams;

export function parseFilters(raw: Raw): CatalogFilters {
  const get = (k: string) => {
    const v = raw instanceof URLSearchParams ? raw.get(k) : raw[k];
    const s = (Array.isArray(v) ? v[0] : v ?? "").trim();
    return s || undefined;
  };
  const q = get("q")?.slice(0, 120);
  const sort = get("sort") as CatalogSort | undefined;
  let subject = get("subject")?.slice(0, 200);
  const genre = new Set(
    (get("genre") ?? "")
      .split(",")
      .map((s) => getGenre(s.trim())?.slug)
      .filter((s): s is string => Boolean(s)),
  );
  const legacy = genreOfSubjectParam(subject);
  if (legacy) {
    genre.add(legacy.slug);
    subject = undefined;
  }
  const p = get("period") ?? (get("era") === "classic" ? "classic" : undefined);
  return {
    q,
    lang: get("lang"),
    sort: sort && SORTS.includes(sort) && (sort !== "relevance" || q) ? sort : undefined,
    subject,
    genre: genre.size ? [...genre].slice(0, 8) : undefined,
    period: p === "classic" || p === "modern" || p === "new" ? p : undefined,
    author: get("author"),
    publisher: get("publisher"),
    type: get("type") === "report" ? "report" : undefined,
    anthology: get("anthology") === "only" ? "only" : undefined,
  };
}

/** Query string for filters (drops empty values). */
export function filterQuery(f: CatalogFilters, extra: Record<string, string | number> = {}) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) {
    const val = Array.isArray(v) ? v.join(",") : v;
    if (val !== undefined && val !== "") sp.set(k, String(val));
  }
  return sp.toString();
}
