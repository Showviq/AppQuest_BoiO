"use client";

// Lists hold work ids; titles and covers come from the device's book list (getBook). Books this
// device has not seen (another reader's log, my library on a new phone), or saw over a day ago (covers
// rotate daily and get added), are fetched once per visit here.

import { type Book, isStale, rememberBooks } from "@/lib/mock-data";

const asked = new Set<string>();
const CHUNK = 100;

/** Fetch the books this device doesn't know yet or knows from over a day ago. Resolves true when any were added. */
export async function ensureBooks(ids: Iterable<string>): Promise<boolean> {
  const missing = [...new Set(ids)].filter((id) => id && !asked.has(id) && isStale(id));
  if (!missing.length) return false;
  missing.forEach((id) => asked.add(id));
  let added = false;
  for (let i = 0; i < missing.length; i += CHUNK) {
    try {
      const r = await fetch(`/api/books?ids=${missing.slice(i, i + CHUNK).join(",")}`);
      if (!r.ok) continue;
      const { books } = (await r.json()) as { books: Book[] };
      rememberBooks(books);
      added ||= books.length > 0;
    } catch {}
  }
  return added;
}
