// URL ⇄ list filters for the catalog, shared by pages, the API and the client list.
// Genres (D-028) are Boi-O genre slugs, several joined by commas: /browse?genre=novel,poetry.
// Old links keep working: ?subject=<group key or genre slug> becomes a genre, ?era=classic the
// Classic period.

import { genreOfSubjectParam, getGenre, type Period } from "@/lib/genres";
import { getStudyField } from "@/lib/study";

/**
 * Lists of one or a few book types (docs/catalog/types.md "Book types"), as the values of work.kind_hint. These types stay
 * out of the ordinary lists, so each has a place of its own:
 * report = a publisher's Reports tab; study = the Study page and tabs; documents = the second group in search;
 * consult = the closed row on a genre page.
 */
export const LIST_TYPES = {
  report: ["report"],
  study: ["academic"],
  documents: ["academic", "report", "periodical"],
  consult: ["academic", "reference"],
} as const;
export type ListType = keyof typeof LIST_TYPES;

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
  type?: ListType;
  /** With type "study": a field of study (lib/study.ts). */
  field?: string;
  /** "only": an author's anthologies (docs/catalog/types.md "Anthologies"), the "Appears in" list. */
  anthology?: "only";
};

/** Works per page in lists. */
export const PAGE = 20;

/** The page number in the URL (?page=), from 1. It is not a filter: changing a filter starts at page 1. */
export function parsePage(raw: Record<string, string | string[] | undefined>): number {
  const n = Number(Array.isArray(raw.page) ? raw.page[0] : raw.page);
  return Number.isInteger(n) && n > 1 ? Math.min(n, 100_000) : 1;
}
/** A list of books can be paged this far: each page reads every book before it, and filters or search lead to the rest sooner. */
export const PAGES_MAX = 500;
/** Pages in a list of `total` books; undefined when it was not counted. */
export const pageCount = (total: number | undefined) => (total === undefined ? undefined : Math.min(PAGES_MAX, Math.max(1, Math.ceil(total / PAGE))));
/** Address of one page of a list; page 1 is the plain address. */
export function pageHref(path: string, query: string, page: number, hash = "") {
  const qs = [query, page > 1 ? `page=${page}` : ""].filter(Boolean).join("&");
  return `${path}${qs ? `?${qs}` : ""}${hash}`;
}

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
    type: Object.hasOwn(LIST_TYPES, get("type") ?? "") ? (get("type") as ListType) : undefined,
    field: getStudyField(get("field"))?.slug,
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
