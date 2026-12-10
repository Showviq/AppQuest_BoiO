"use client";

// Favourite 10 (D-018): up to ten books pinned to the top of my profile.
// Stored as `favourite: true` on library entries; until I pick any, the demo
// profile's featured books stand in.

import { Check, Pencil, Plus, Search, SearchX } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { EmptyState, searchField } from "@/components/ui";
import { books, getBook, searchBooks } from "@/lib/mock-data";
import { getPerson } from "@/lib/mock/people";
import { bookHref } from "@/lib/links";

export const FAVOURITE_MAX = 10;

export function FavouriteTen() {
  const t = useT();
  const num = useNum();
  const { library, set } = useLibrary();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const picked = Object.entries(library)
    .filter(([, e]) => e.favourite)
    .sort(([, a], [, b]) => a.updated - b.updated)
    .map(([id]) => id);
  const fallback = picked.length === 0;
  const ids = (fallback ? (getPerson("me")?.featured ?? []) : picked).slice(0, FAVOURITE_MAX);
  const favs = ids.map(getBook).filter((b) => b !== undefined);
  const full = favs.length >= FAVOURITE_MAX;

  const mark = (id: string, favourite: boolean) =>
    // A book I favourite but never added counts as read.
    set(id, library[id] ? { favourite } : { favourite, shelf: "read" });

  const toggle = (id: string) => {
    const on = ids.includes(id);
    if (!on && full) return;
    // First edit while showing the stand-ins: keep them as real picks.
    if (fallback) ids.filter((f) => f !== id).forEach((f) => mark(f, true));
    mark(id, !on);
  };

  // Library books first (most likely picks), then the rest of the catalogue.
  const pool = q.trim() ? searchBooks(q) : [...books].sort((a, b) => Number(!library[a.id]) - Number(!library[b.id]));

  return (
    <section aria-labelledby="fav-ten" className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="fav-ten" className="font-display text-xs font-extrabold uppercase tracking-[0.15em] text-ink-soft">
          {t("Favourite 10", "প্রিয় ১০")}
        </h2>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="-mr-2 inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-forest transition-colors hover:bg-forest-soft"
        >
          <Pencil size={14} aria-hidden /> {t("Edit", "এডিট")}
        </button>
      </div>
      <ul className="grid grid-cols-5 gap-2">
        {favs.map((b) => (
          <li key={b.id}>
            <Link href={bookHref(b.id)} className="block rounded-md">
              <BookCover book={b} size="sm" fill />
            </Link>
          </li>
        ))}
        {!full && (
          <li>
            <button
              type="button"
              onClick={() => setOpen(true)}
              aria-label={t("Add a favourite", "প্রিয় বই যোগ করুন")}
              className="grid aspect-[2/3] w-full place-items-center rounded-[3px_8px_8px_3px] border-2 border-dashed border-line-strong/50 text-ink-soft transition-colors hover:border-forest hover:text-forest"
            >
              <Plus size={18} aria-hidden />
            </button>
          </li>
        )}
      </ul>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("Favourite 10", "প্রিয় ১০")}>
        <div className="mb-3 flex items-center gap-3">
          <div className="relative flex-1">
            <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t("Search", "খুঁজুন")}
              aria-label={t("Search books", "বই খুঁজুন")}
              className={searchField}
            />
          </div>
          <span className="shrink-0 text-sm font-semibold tabular-nums" aria-live="polite">
            {num(favs.length)}/{num(FAVOURITE_MAX)}
          </span>
        </div>
        {pool.length === 0 && <EmptyState compact icon={SearchX} title={t("No books match", "কোনো বই মেলেনি")} />}
        <ul className="divide-y divide-line">
          {pool.map((b) => {
            const on = ids.includes(b.id);
            const blocked = !on && full;
            return (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => toggle(b.id)}
                  disabled={blocked}
                  aria-pressed={on}
                  className="flex w-full items-center gap-3 py-2 text-left transition-opacity disabled:opacity-40"
                >
                  <BookCover book={b} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif">{b.title}</span>
                    <span className="block truncate text-sm text-ink-soft">{b.author}</span>
                  </span>
                  <span
                    aria-hidden
                    className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${
                      on ? "border-forest bg-forest text-on-forest" : "border-line-strong/60"
                    }`}
                  >
                    {on && <Check size={14} strokeWidth={3} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Sheet>
    </section>
  );
}
