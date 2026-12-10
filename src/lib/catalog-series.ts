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
