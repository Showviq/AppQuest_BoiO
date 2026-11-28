"use client";

import { ScanBarcode, Search, SlidersHorizontal, Sparkles, Store } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { RailHead, ShelfTile } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { Stars } from "@/components/stars";
import { Avatar, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { books, moods } from "@/lib/mock-data";
import { moodCards } from "@/lib/mock/discovery";
import { publicShelves } from "@/lib/mock/public-shelves";
import { popularAuthors } from "@/lib/search";

const moodBn = (m: string) => moodCards.find((c) => c.id === m || c.label === m)?.bn ?? m;

export default function Discover() {
  const t = useT();
  const n = useNum();
  const [mood, setMood] = useState<string | null>(null);

  const results = useMemo(() => {
    const base = [...books].sort((a, b) => b.ratings - a.ratings);
    return mood ? base.filter((b) => b.moods.includes(mood)) : base;
  }, [mood]);
  const shelves = [...publicShelves].sort((a, b) => b.saves - a.saves);
  const authors = popularAuthors().slice(0, 10);

  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute -top-4 right-0 size-40 overflow-hidden">
        <Lotus className="absolute -right-16 -top-16 size-56 text-forest opacity-10" />
      </div>

      <PageTitle
        action={
          <Link
            href="/scan"
            aria-label={t("Scan ISBN", "ISBN স্ক্যান")}
            title={t("Scan ISBN", "ISBN স্ক্যান")}
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <ScanBarcode size={22} aria-hidden />
          </Link>
        }
      >
        {t("Discover", "আবিষ্কার")}
      </PageTitle>

      <Link
        href="/search"
        className="relative flex h-14 items-center gap-3 rounded-full border border-line-strong/50 bg-surface px-5 text-ink-soft shadow-xs transition-colors hover:border-line-strong"
      >
        <Search size={20} className="text-forest" aria-hidden />
        <span className="truncate">{t("Books, authors, shelves, readers…", "বই, লেখক, শেলফ, পাঠক…")}</span>
      </Link>

      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {[
          { href: "/browse", label: t("Browse", "ব্রাউজ"), icon: SlidersHorizontal },
          { href: "/moods", label: t("Moods", "মুড"), icon: Sparkles },
          { href: "/publishers", label: t("Publishers", "প্রকাশক"), icon: Store },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2 text-sm font-medium shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <Icon size={16} className="shrink-0 text-forest" aria-hidden /> <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      <section aria-labelledby="h-d-shelves" className="mt-10">
        <RailHead id="h-d-shelves" title={t("Popular shelves", "জনপ্রিয় শেলফ")} href="/search?type=shelf" />
        <Rail className="gap-3 pb-2 pt-1">
          {shelves.map((s) => (
            <li key={s.id} className="w-44 shrink-0">
              <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
            </li>
          ))}
        </Rail>
      </section>

      <section aria-labelledby="h-d-authors" className="mt-10">
        <RailHead id="h-d-authors" title={t("Authors", "লেখক")} href="/authors" />
        <Rail className="gap-4 pb-2 pt-1">
          {authors.map((a) => (
            <li key={a.id} className="w-20 shrink-0">
              <Link href={`/author/${a.id}`} className="group flex flex-col items-center gap-1.5 text-center">
                <Avatar name={a.nameAlt} size="lg" />
                <span className="line-clamp-2 text-xs leading-tight group-hover:text-forest">{a.name}</span>
              </Link>
            </li>
          ))}
        </Rail>
      </section>

      <section aria-labelledby="h-d-books" className="mt-10">
        <RailHead id="h-d-books" title={t("Books by mood", "মুড অনুযায়ী বই")} href="/moods" />
        <Rail as="div" className="gap-2 pb-1" role="group" label={t("Moods", "মুড")}>
          {moods.map((m) => (
            <Chip key={m} active={mood === m} onClick={() => setMood(mood === m ? null : m)}>
              {t(m, moodBn(m))}
            </Chip>
          ))}
        </Rail>
        {results.length === 0 && (
          <div className="mt-5">
            <EmptyState compact title={t("No books for this mood yet", "এই মুডে এখনো বই নেই")} />
          </div>
        )}
        <ul className="mt-5 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
          {results.map((b) => (
            <li key={b.id}>
              <Link href={`/book/${b.id}`} className="group block rounded-lg">
                <BookCover book={b} fill />
                <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
                <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
                <span className="flex items-center gap-1 text-2xs text-ink-soft">
                  <Stars value={b.rating} size={11} /> {n(b.rating)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
