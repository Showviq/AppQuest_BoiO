// Series helpers shared by the server (search results) and the series page.

type Entry = { authors: string | null; is_collection: boolean };

/** The section a series page opens on: whichever is larger (books on a tie). */
export const largerSection = (books: number, collections: number): "books" | "volumes" =>
  collections > books ? "volumes" : "books";

/**
 * A series' main author(s), for its header and search card: counted per person over the larger
 * section (books, or volumes and collections: তিন গোয়েন্দা is mostly omnibus volumes), entries in
 * series order. Everyone credited on at least a third of those entries, at most two, earliest
 * first: তিন গোয়েন্দা → "রকিব হাসান · শামসুদ্দীন নওয়াব"; মাসুদ রানা → কাজী আনোয়ার হোসেন alone
 * (a co-author on 2 of 52 books doesn't count). Null when no entry credits anyone.
 */
export function majorAuthors(entries: Entry[]): string | null {
  const books = entries.filter((e) => !e.is_collection);
  const colls = entries.filter((e) => e.is_collection);
  const pool = (largerSection(books.length, colls.length) === "books" ? books : colls).filter((e) => e.authors);
  const credited = pool.length ? pool : entries.filter((e) => e.authors);
  const stats = new Map<string, { n: number; first: number }>();
  credited.forEach((e, i) => {
    for (const name of new Set((e.authors ?? "").split(", ").map((s) => s.trim()).filter(Boolean))) {
      const s = stats.get(name);
      if (s) s.n++;
      else stats.set(name, { n: 1, first: i });
    }
  });
  const ranked = [...stats.entries()].sort((a, b) => b[1].n - a[1].n || a[1].first - b[1].first);
  if (!ranked.length) return null;
  return ranked
    .filter(([, s], i) => i === 0 || s.n * 3 >= credited.length)
    .slice(0, 2)
    .sort((a, b) => a[1].first - b[1].first)
    .map(([name]) => name)
    .join(" · ");
}

/** Series.kind (catalog/boio_catalog/sets.py series_kind). */
export type SeriesKind = "story" | "set" | "parts" | "list" | "magazine";
/** The kinds people may choose; a magazine comes from the catalog's own list (catalog/boio_catalog/magazines.py). */
export const SERIES_KINDS: SeriesKind[] = ["story", "set", "parts", "list"];

/** What laying out a series needs of each entry. */
export type Placed = {
  work_id: string;
  title: string;
  position: string | null;
  sort_key: number | null;
  set_publisher: { id: string; name: string } | null;
  set_tag: string | null;
};
/** catalog.series.about: what a magazine's page says about it. */
export type MagazineAbout = {
  publisher?: string;
  editor?: string;
  founded?: number;
  ended?: number;
  frequency?: "weekly" | "fortnightly" | "monthly" | "bimonthly" | "quarterly" | "half-yearly" | "yearly" | "irregular";
  url?: string;
};
/** The year an issue's sort key names (20130605 → 2013); null for a numbered or undated issue. */
export const issueYear = (sortKey: number | null): number | null => (sortKey != null && sortKey >= 1e7 ? Math.floor(sortKey / 1e4) : null);

export type Slot<T> = { h: T; n: number | null } | { gap: [number, number] };
export type SetGroup<T> = { key: string; name: string | null; tag: string | null; items: T[] };

const latin = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** series.py orders variants of a set (অমনিবাস, সমগ্র) by adding 1000 each: 2003 is volume 3 of the second. */
const VARIANT = 1000;

/** The whole number an entry has in its list, or null. */
export function volumeNo(h: Pick<Placed, "position" | "sort_key">, set: boolean): number | null {
  if (h.sort_key == null || !h.position || !/[\d০-৯]/.test(h.position)) return null;
  const n = set ? h.sort_key % VARIANT : h.sort_key;
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Where an entry stands in its list: its number, or for half of a split volume ("২/১") the number it is half of. */
function placeNo(h: Pick<Placed, "position" | "sort_key">, set: boolean): number | null {
  const n = volumeNo(h, set);
  if (n != null || h.sort_key == null || !h.position) return n;
  const half = /(\d+)\s*\/\s*\d+/.exec(latin(h.position));
  return half && Number(half[1]) === Math.floor(set ? h.sort_key % VARIANT : h.sort_key) ? Number(half[1]) : null;
}

/** The last number an entry covers: "১০১–১০২" is 102. */
function lastNo(position: string | null, first: number): number {
  const m = position && /(\d+)\D{0,3}\s*[–-]\s*(\d+)/.exec(latin(position));
  return m && Number(m[1]) === first && Number(m[2]) > first ? Number(m[2]) : first;
}

/**
 * Entries in order with the missing numbers as gaps (a run of them is one gap); unnumbered ones last.
 * No gaps when fewer than a third of the numbers are known (মাসুদ রানা, 52 of 466): the list would be
 * mostly holes.
 */
export function withGaps<T extends Placed>(items: T[], set: boolean): Slot<T>[] {
  const all = items.map((h) => ({ h, n: placeNo(h, set) }));
  const numbered = all.filter((x): x is { h: T; n: number } => x.n != null).sort((a, b) => a.n - b.n || (a.h.sort_key ?? 0) - (b.h.sort_key ?? 0));
  const loose = all.filter((x) => x.n == null);
  const known = new Set<number>();
  for (const x of numbered) for (let i = x.n; i <= lastNo(x.h.position, x.n); i++) known.add(i);
  const max = Math.max(0, ...known);
  if (known.size < 2 || known.size * 3 < max) return [...numbered, ...loose];
  const out: Slot<T>[] = [];
  let next = 1;
  for (const x of numbered) {
    if (x.n > next) out.push({ gap: [next, x.n - 1] });
    out.push(x);
    next = Math.max(next, lastNo(x.h.position, x.n) + 1);
  }
  return [...out, ...loose];
}

/**
 * A set's volumes per publisher and arrangement (ঐতিহ্য's volume 5 is not বিশ্বভারতী's), largest first;
 * volumes of no known set last.
 */
export function setGroups<T extends Placed>(items: T[]): SetGroup<T>[] {
  const by = new Map<string, SetGroup<T>>();
  for (const h of items) {
    const key = h.set_publisher ? `${h.set_publisher.id}|${h.set_tag ?? ""}` : "";
    const g = by.get(key) ?? { key, name: h.set_publisher?.name ?? null, tag: h.set_publisher ? h.set_tag : null, items: [] };
    g.items.push(h);
    by.set(key, g);
  }
  return [...by.values()].sort((a, b) => Number(!a.key) - Number(!b.key) || b.items.length - a.items.length);
}

/** Who published these books, most of them first; books that name no publisher don't count. */
export function publishersOf(items: { publisher_bn: string | null; publisher_en: string | null }[]): string[] {
  const n = new Map<string, number>();
  for (const h of items) {
    const name = h.publisher_bn ?? h.publisher_en;
    if (name) n.set(name, (n.get(name) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

const GENERIC =
  /^(?:(?:শ্রেষ্ঠ|নির্বাচিত|সেরা|কিশোর|শিশু|ছোট|ছোটগল্প|উপন্যাস|গল্প|রচনা|কবিতা|কাব্য|প্রবন্ধ|নাটক|সায়েন্স|ফিকশন|রহস্য|ভৌতিক|সমগ্র|সংগ্রহ|সংকলন|সম্ভার|রচনাবলী|রচনাবলি|অমনিবাস|collected|works|stories|novels|complete|selected)\s*)+$/i;

/** "উপন্যাস সমগ্র" names no one: shown as "উপন্যাস সমগ্র · বিভূতিভূষণ বন্দ্যোপাধ্যায়". */
export const isGenericSeries = (title: string) => GENERIC.test(title.trim());
export const seriesName = (title: string, authors: string | null) => (authors && isGenericSeries(title) ? `${title} · ${authors}` : title);

/** Spelling folds that make "রচনাবলী" and "রচনাবলি" one word. */
const fold = (s: string) => s.normalize("NFC").toLowerCase().replace(/ী/g, "ি").replace(/ূ/g, "ু").replace(/ণ/g, "ন").replace(/[\s\-–—.:‌‍]/g, "");
const NUMBERING =
  /(?:(?:প্রথম|দ্বিতীয়|দ্বিতীয়|তৃতীয়|তৃতীয়|চতুর্থ|পঞ্চম|ষষ্ঠ|সপ্তম|অষ্টম|নবম|দশম|[\d০-৯]+\s*(?:ম|য়|য়|র্থ|ষ্ঠ|তম|শ|st|nd|rd|th)?)\s*(?:খণ্ড|খন্ড|পর্ব|ভাগ|volume|vol|part)?|(?:খণ্ড|খন্ড|পর্ব|ভাগ|ভলিউম|volume|vol|part))(?![\u0980-\u09FFa-z])/giu;

/** What a volume's title says beyond the series name and its number: "সমগ্র উপন্যাস"; null when nothing. */
export function volumeOwnName(title: string, series: string): string | null {
  const want = fold(series);
  let cut = 0;
  for (let i = 1; i <= title.length; i++) if (fold(title.slice(0, i)) === want) cut = i;
  if (!cut) return title;
  const rest = title.slice(cut).replace(NUMBERING, " ").replace(/[()[\]:,–—|-]+/g, " ").replace(/\s+/g, " ").trim();
  return rest.replace(/[^\p{L}]/gu, "").length >= 3 ? rest : null;
}

/** A book's title without the bracket or prefix that repeats its series: "গ্যাংটকে গণ্ডগোল ( ফেলুদা সিরিজ ৫ )". */
export function bookTitleInSeries(title: string, series: string): string {
  const want = fold(series);
  const out = title
    .replace(/\s*[([]([^()[\]]*)[)\]]/g, (all, inside: string) => (/সিরিজ|series/i.test(inside) || (want && fold(inside).startsWith(want)) ? "" : all))
    .replace(/\s+/g, " ")
    .trim();
  // "সাইমুম সিরিজ ১৬ : মধ্য এশিয়ায় কালোমেঘ", "Diary of a Wimpy Kid 9 : Long Haul"
  const lead = /^(.+?)\s*(?:সিরিজ|series)?\s*[-–]?\s*[\d০-৯]+\s*[:–-]\s*(\S.+)$/i.exec(out);
  if (lead && want && fold(lead[1]).replace(/সিরিজ$|series$/, "") === want.replace(/সিরিজ$|series$/, "")) return lead[2];
  return out || title;
}
