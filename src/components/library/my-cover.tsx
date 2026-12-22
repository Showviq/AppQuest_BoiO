"use client";

// A book in my own lists shows the cover of my copy (D-072), not the book's general one. An edition
// with no cover gets the generated cloth cover, as on the book page. Covers are looked up by edition,
// all of a page's in one request; until the answer comes the general cover stands in.

import { useEffect, useSyncExternalStore } from "react";
import { BookCover } from "@/components/book-cover";
import { useLibrary } from "@/components/library-store";
import type { EditionChoice } from "@/lib/editions";
import type { Book } from "@/lib/mock-data";

/** Edition id → its cover (null: it has none). */
const covers = new Map<string, string | null>();
const asked = new Set<string>();
const listeners = new Set<() => void>();
let queue: string[] = [];
const CHUNK = 100;

const tell = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** Editions a list already loaded: their covers show at once when one is picked. */
export function rememberEditionCovers(list: EditionChoice[]) {
  for (const e of list) covers.set(e.id, e.cover);
  tell();
}

async function flush() {
  const ids = queue;
  queue = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const part = ids.slice(i, i + CHUNK);
    try {
      const r = await fetch(`/api/catalog/editions?ids=${part.join(",")}`);
      if (!r.ok) throw new Error(String(r.status));
      const d = (await r.json()) as { covers: Record<string, string | null> };
      for (const [id, c] of Object.entries(d.covers)) covers.set(id, c);
    } catch {
      part.forEach((id) => asked.delete(id)); // asked again the next time it is shown
    }
  }
  tell();
}

function ask(id: string) {
  if (covers.has(id) || asked.has(id)) return;
  asked.add(id);
  if (!queue.length) setTimeout(flush, 0);
  queue.push(id);
}

export function MyCover({ book, ...rest }: { book: Book; size?: "sm" | "md" | "lg"; fill?: boolean }) {
  const { library } = useLibrary();
  const id = library[book.id]?.editionId;
  const cover = useSyncExternalStore(
    subscribe,
    () => (id ? covers.get(id) : undefined),
    () => undefined,
  );
  useEffect(() => {
    if (id) ask(id);
  }, [id]);
  return <BookCover book={cover === undefined ? book : { ...book, coverUrl: cover }} {...rest} />;
}
