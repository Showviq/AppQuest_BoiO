"use client";

// Choosing the book first, for a review or a highlight opened without one.

import { ChevronRight, Search } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useBookSearch } from "@/components/book-search";
import { RequestBookLink } from "@/components/catalog/book-request";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { By } from "@/components/names";
import { searchField } from "@/components/ui";
import { capsOf } from "@/lib/book-types";
import { type Book, getBook, rememberBook } from "@/lib/mock-data";

/** Pick a book: my Reading / Want list first, or search the catalog (useBookSearch). */
export function BookPicker({ onPick: pick, only, can }: { onPick: (b: Book) => void; only?: "reading"; /** What the book is picked for: a type that has none can't be chosen. */ can?: "review" | "highlight" }) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
  const [q, setQ] = useState("");
  const search = useBookSearch(q);
  const onPick = (b: Book) => {
    rememberBook(b);
    pick(b);
  };
  const results = q.trim()
    ? search.books
    : Object.entries(library)
        .filter(([, e]) => e.shelf === "reading" || (only !== "reading" && e.shelf === "want"))
        .sort(([, a], [, b]) => b.updated - a.updated)
        .map(([id]) => getBook(id))
        .filter((b): b is Book => Boolean(b))
        .slice(0, 6);

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{t("Search books", "বই খুঁজুন")}</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Title or author", "বই বা লেখক")}
          className={searchField}
          autoComplete="off"
        />
      </label>
      {!q.trim() && results.length > 0 && (
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("From your library", "আপনার লাইব্রেরি থেকে")}</p>
      )}
      <ul className="mt-2 flex flex-col" aria-live="polite">
        {results.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              disabled={!!can && !capsOf(b.type)[can]}
              onClick={() => onPick(b)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors enabled:hover:bg-surface-2 disabled:opacity-60"
            >
              <BookCover book={b} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{b.title}</span>
                <span className="block truncate text-sm text-ink-soft">
                  {can && !capsOf(b.type)[can] ? (
                    can === "review" ? t("Not reviewed here", "এ ধরনের বইয়ের রিভিউ হয় না") : t("No highlights for this kind of book", "এ ধরনের বইয়ের হাইলাইট হয় না")
                  ) : (
                    <>
                      <By b={b} />
                      {b.year ? <> · {num(b.year)}</> : null}
                    </>
                  )}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && results.length === 0 && !search.busy && (
        <div className="flex flex-col items-center py-4 text-sm text-ink-soft">
          {t("No books found", "কোনো বই পাওয়া যায়নি")}
          <RequestBookLink title={q} />
        </div>
      )}
    </div>
  );
}
