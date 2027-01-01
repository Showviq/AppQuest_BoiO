"use client";

// Lists hold work ids; titles and covers come from the device's book list (getBook). Books this
// device has not seen (another reader's log, my library on a new phone), or saw over a day ago (covers
// rotate daily and get added), are fetched once per visit here.

import { type Book, isStale, rememberBooks } from "@/lib/mock-data";

const asked = new Set<string>();
/** Books on their way, so a second list asking for the same ones waits instead of never drawing them. */
const coming = new Map<string, Promise<boolean>>();
const CHUNK = 100;
/** Requests at once: a large library on a new phone arrives sooner, and the server is not flooded. */
const AT_ONCE = 3;

/** Fetch the books this device doesn't know yet or knows from over a day ago. Resolves true when any were added. */
export async function ensureBooks(ids: Iterable<string>): Promise<boolean> {
  const all = [...new Set(ids)];
  const waits = new Set(all.flatMap((id) => coming.get(id) ?? []));
  const missing = all.filter((id) => id && !asked.has(id) && isStale(id));
  if (missing.length) {
    missing.forEach((id) => asked.add(id));
    const load = fetchBooks(missing).finally(() => missing.forEach((id) => coming.delete(id)));
    missing.forEach((id) => coming.set(id, load));
    waits.add(load);
  }
  return (await Promise.all(waits)).some(Boolean);
}

async function fetchBooks(missing: string[]): Promise<boolean> {
  let added = false;
  let next = 0;
  const take = async () => {
    while (next < missing.length) {
      const i = next;
      next += CHUNK;
      try {
        const r = await fetch(`/api/books?ids=${missing.slice(i, i + CHUNK).join(",")}`);
        if (!r.ok) continue;
        const { books } = (await r.json()) as { books: Book[] };
        rememberBooks(books);
        added ||= books.length > 0;
      } catch {}
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, take));
  return added;
}
