"use client";

import { BookOpen, Clock, Drama, PenTool, Search as SearchIcon, SearchX, TrendingUp, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { Stars } from "@/components/stars";
import { BackButton, Badge, buttonClass, EmptyState } from "@/components/ui";
import { type Suggestion, suggest, trendingSearches } from "@/lib/mock/discovery";
import { searchBooks } from "@/lib/mock-data";

const RECENT = "boio-recent-searches";
const kindIcon = { book: BookOpen, author: PenTool, character: Drama };
const kindLabel = { book: "Book", author: "Author", character: "Character" };
const isLatin = (s: string) => /^[\x00-\x7F]*$/.test(s);

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [submitted, setSubmitted] = useState(params.get("q") ?? "");
  const [recent, setRecent] = useState<string[]>([]);
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT) ?? "[]"));
    } catch {}
  }, []);

  const suggestions = useMemo(() => suggest(q, searchBooks), [q]);
  const results = useMemo(() => searchBooks(submitted), [submitted]);

  const commit = (term: string) => {
    const t = term.trim();
    if (!t) return;
    setQ(t);
    setSubmitted(t);
    setFocused(false);
    const next = [t, ...recent.filter((r) => r !== t)].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(RECENT, JSON.stringify(next));
    } catch {}
  };

  const open = (s: Suggestion) => {
    if (s.kind === "book") router.push(`/book/${s.id}`);
    else if (s.kind === "character") router.push(`/book/${s.bookId}`);
    else commit(s.alt);
  };

  // "Himu → হিমু" when the reader typed one script and the match is in the other.
  const bridge =
    submitted && results[0] && isLatin(submitted) !== isLatin(results[0].title)
      ? `${submitted} ↔ ${results[0].title}`
      : null;

  const showDropdown = focused && q.trim().length > 0 && suggestions.length > 0;

  return (
    <>
      <div className="flex items-center gap-1">
        <BackButton />
        <form
          className="relative mb-1 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            commit(q);
          }}
        >
          <SearchIcon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            placeholder="বই, লেখক, চরিত্র… Himu"
            aria-label="Search"
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls="suggestions"
            className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 text-base outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setSubmitted("");
              }}
              aria-label="Clear search"
              className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X size={16} aria-hidden />
            </button>
          )}

          {showDropdown && (
            <ul
              id="suggestions"
              role="listbox"
              className="absolute inset-x-0 top-14 z-30 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl"
            >
              {suggestions.map((s) => {
                const Icon = kindIcon[s.kind];
                return (
                  <li key={`${s.kind}-${s.id}`} role="option" aria-selected={false}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => open(s)}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                    >
                      {s.kind === "book" ? (
                        <span className="w-8">
                          <BookCover book={s.book} size="sm" />
                        </span>
                      ) : (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
                          <Icon size={16} aria-hidden />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{s.label}</span>
                        <span className="block truncate text-xs text-ink-soft">{s.alt}</span>
                      </span>
                      <Badge>{kindLabel[s.kind]}</Badge>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </form>
      </div>

      {!submitted ? (
        <div className="mt-6 flex flex-col gap-6">
          {recent.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink-soft">Recent</h2>
                <button
                  onClick={() => {
                    setRecent([]);
                    try {
                      localStorage.removeItem(RECENT);
                    } catch {}
                  }}
                  className="min-h-9 rounded-full px-2 text-sm font-medium text-forest underline-offset-4 hover:underline"
                >
                  Clear
                </button>
              </div>
              <ul>
                {recent.map((r) => (
                  <li key={r}>
                    <button
                      onClick={() => commit(r)}
                      className="-mx-2 flex h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-2"
                    >
                      <Clock size={16} className="shrink-0 text-ink-soft" aria-hidden /> <span className="truncate">{r}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-sm font-semibold text-ink-soft">Trending</h2>
            <div className="flex flex-wrap gap-2">
              {trendingSearches.map((t) => (
                <button key={t} onClick={() => commit(t)} className={buttonClass("outline", "sm", "gap-1.5 px-3 font-medium")}>
                  <TrendingUp size={14} className="text-gold" aria-hidden /> {t}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <section className="mt-4">
          <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-soft" aria-live="polite">
            {results.length} results{bridge && <Badge>{bridge}</Badge>}
          </p>
          {results.length === 0 ? (
            <EmptyState
              icon={SearchX}
              title={`No books match “${submitted}”`}
              action={
                <Link href="/browse" className={buttonClass("outline", "sm")}>
                  Browse
                </Link>
              }
            />
          ) : (
            <ul className="divide-y divide-line">
              {results.map((b) => (
                <li key={b.id}>
                  <Link href={`/book/${b.id}`} className="-mx-2 flex gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                    <BookCover book={b} size="sm" />
                    <div className="min-w-0">
                      <p className="font-serif text-lg leading-snug">{b.title}</p>
                      <p className="break-words text-sm text-ink-soft">
                        {b.titleAlt} · {b.author}
                      </p>
                      <Stars value={b.rating} size={12} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}
