"use client";

import { SearchX, ScanBarcode, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { Stars } from "@/components/stars";
import { Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { books, moods, searchBooks } from "@/lib/mock-data";

export default function Discover() {
  const [q, setQ] = useState("");
  const [mood, setMood] = useState<string | null>(null);

  const results = useMemo(() => {
    const base = q.trim() ? searchBooks(q) : [...books].sort((a, b) => b.ratings - a.ratings);
    return mood ? base.filter((b) => b.moods.includes(mood)) : base;
  }, [q, mood]);

  return (
    <>
      <PageTitle
        action={
          <Link
            href="/scan"
            aria-label="Scan ISBN"
            title="Scan ISBN"
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <ScanBarcode size={22} aria-hidden />
          </Link>
        }
      >
        Discover
      </PageTitle>

      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="বই, লেখক… Himu, Feluda"
          aria-label="Search books"
          className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 text-base outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong"
        />
        {q && (
          <button
            onClick={() => setQ("")}
            aria-label="Clear search"
            className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {[
          { href: `/search${q ? `?q=${encodeURIComponent(q)}` : ""}`, label: "Search", icon: Search },
          { href: "/browse", label: "Browse", icon: SlidersHorizontal },
          { href: "/moods", label: "Moods", icon: Sparkles },
        ].map(({ href, label, icon: Icon }) => (
          <Link key={label} href={href} className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2 text-sm font-medium shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2">
            <Icon size={16} className="shrink-0 text-forest" aria-hidden /> <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      <Rail as="div" className="mt-4 gap-2" role="group" label="Moods">
        {moods.map((m) => (
          <Chip key={m} active={mood === m} onClick={() => setMood(mood === m ? null : m)}>
            {m}
          </Chip>
        ))}
      </Rail>

      {results.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            icon={SearchX}
            title={q.trim() ? `No books match “${q.trim()}”` : "No books for this mood"}
            action={
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setQ("");
                  setMood(null);
                }}
              >
                Clear
              </Button>
            }
          />
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
          {results.map((b) => (
            <li key={b.id}>
              <Link href={`/book/${b.id}`} className="group block rounded-lg">
                <BookCover book={b} fill />
                <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
                <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
                <Stars value={b.rating} size={11} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
