"use client";

// Book search for the + sheet (D-059): the catalog's search-as-you-type (/api/catalog/suggest), so
// a review, highlight or progress can be for any catalog book, merged after the matching demo books.
// A picked catalog book is remembered (rememberBook) so the library, logs and highlights can show it.

import { useEffect, useState } from "react";
import { bookFromHit } from "@/lib/catalog-book";
import { type Book, searchBooks } from "@/lib/mock-data";
import type { WorkHit } from "@/server/catalog/db";

const MIN = 2;
const WAIT_MS = 250;

/** Up to `limit` books for `q`; `busy` while the catalog is being asked. */
export function useBookSearch(q: string, limit = 8) {
  const term = q.trim();
  const [found, setFound] = useState<{ term: string; books: Book[] }>({ term: "", books: [] });

  useEffect(() => {
    if (term.length < MIN) return;
    const ctl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/catalog/suggest?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        const data = (await res.json()) as { hits?: WorkHit[] };
        setFound({ term, books: (data.hits ?? []).map(bookFromHit) });
      } catch {
        // aborted or offline: demo matches still show
        if (!ctl.signal.aborted) setFound({ term, books: [] });
      }
    }, WAIT_MS);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [term]);

  if (!term) return { books: [] as Book[], busy: false };
  const demo = searchBooks(term);
  const catalog = found.term === term ? found.books : [];
  const seen = new Set(demo.map((b) => b.id));
  const books = [...demo, ...catalog.filter((b) => !seen.has(b.id))].slice(0, limit);
  return { books, busy: term.length >= MIN && found.term !== term };
}
