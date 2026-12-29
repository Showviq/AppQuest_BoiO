"use client";

import { By, Title } from "@/components/names";
import { Check, Plus, Search, SearchX } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useBookSearch } from "@/components/book-search";
import { useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { EmptyState, Spinner, buttonClass } from "@/components/ui";
import { type Book, getBook, rememberBook } from "@/lib/mock-data";

/** Add books from the whole catalog; before a search, the books in my library. */
export function AddBooksSheet({ bookIds, onToggle, open, onClose }: { bookIds: string[]; onToggle: (id: string) => void; open: boolean; onClose: () => void }) {
  const t = useT();
  const [q, setQ] = useState("");
  const { library } = useLibrary();
  const found = useBookSearch(q, 20);
  const own = Object.entries(library)
    .filter(([, e]) => e.shelf || e.owned)
    .sort((a, b) => (b[1].updated ?? 0) - (a[1].updated ?? 0))
    .map(([id]) => getBook(id))
    .filter((b): b is Book => Boolean(b))
    .slice(0, 40);
  const list = q.trim() ? found.books : own;
  return (
    <Sheet open={open} onClose={onClose} title={t("Add books", "বই যোগ করুন")}>
      <div className="relative">
        <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Title or author", "বই বা লেখকের নাম")}
          aria-label={t("Search books", "বই খুঁজুন")}
          className="h-11 w-full rounded-full border border-line-strong/50 bg-surface pl-10 pr-10 outline-none placeholder:text-ink-soft/70 hover:border-line-strong"
        />
        {found.busy && <Spinner className="absolute right-3.5 top-3 text-ink-soft" />}
      </div>
      {!q.trim() && own.length > 0 && <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-ink-soft">{t("Your library", "আপনার লাইব্রেরি")}</p>}
      {q.trim() && !found.busy && list.length === 0 && (
        <div className="mt-3">
          <EmptyState compact icon={SearchX} title={`${t("No books match", "কোনো বই মেলেনি")} “${q.trim()}”`} />
        </div>
      )}
      <ul className="mt-2 min-h-[40dvh] divide-y divide-line">
        {list.map((b) => {
          const on = bookIds.includes(b.id);
          return (
            <li key={b.id} className="flex items-center gap-3 py-2">
              <span className="w-10 shrink-0">
                <BookCover book={b} size="sm" fill />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-serif leading-snug"><Title b={b} /></span>
                <span className="block truncate text-xs text-ink-soft"><By b={b} /></span>
              </span>
              <button
                type="button"
                onClick={() => {
                  rememberBook(b);
                  onToggle(b.id);
                }}
                aria-pressed={on}
                aria-label={`${on ? t("Added", "যোগ হয়েছে") : t("Add", "যোগ")}: ${b.title}`}
                className={buttonClass(on ? "secondary" : "primary", "sm", "shrink-0 px-3")}
              >
                {on ? <Check size={16} aria-hidden /> : <Plus size={16} aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}
