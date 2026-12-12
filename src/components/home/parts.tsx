"use client";

// Small building blocks shared by Home, Discover, Search and entity pages.

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { type Book, getBook } from "@/lib/mock-data";
import { getPerson, useReaders } from "@/components/social/readers-store";
import { bookHref } from "@/lib/links";

/** Section heading in the display face, with an optional "All" link. */
export function RailHead({ id, title, href, more, extra }: { id?: string; title: string; href?: string; more?: string; extra?: React.ReactNode }) {
  const t = useT();
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <h2 id={id} className="truncate font-display text-xl font-extrabold tracking-tight">
          {title}
        </h2>
        {extra}
      </div>
      {href && (
        <Link href={href} className="inline-flex shrink-0 items-center gap-0.5 text-sm font-semibold text-forest underline-offset-4 hover:underline">
          {more ?? t("All", "সব")} <ChevronRight size={16} aria-hidden />
        </Link>
      )}
    </div>
  );
}

const isBook = (b: Book | undefined): b is Book => Boolean(b);

/** Up to three covers fanned out, for shelf tiles. */
export function StackedCovers({ bookIds, className = "" }: { bookIds: string[]; className?: string }) {
  const bs = bookIds.map(getBook).filter(isBook).slice(0, 3);
  return (
    <span className={`relative block h-24 w-full ${className}`} aria-hidden>
      {bs.map((b, i) => (
        <span
          key={b.id}
          className="absolute top-0 w-16 transition-transform duration-200 group-hover:-translate-y-0.5"
          style={{ left: i * 44, zIndex: 3 - i, rotate: `${(i - 1) * 3}deg` }}
        >
          <BookCover book={b} size="sm" fill />
        </span>
      ))}
    </span>
  );
}

export type ShelfTileData = { id: string; name: string; owner: string; bookIds: string[]; saves?: number };

/** Shelf card: stacked covers, name, owner, book count. */
export function ShelfTile({ shelf, href }: { shelf: ShelfTileData; href: string }) {
  const t = useT();
  const n = useNum();
  useReaders();
  const owner = getPerson(shelf.owner);
  return (
    <Link href={href} className="group block rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors hover:border-line-strong">
      <StackedCovers bookIds={shelf.bookIds} />
      <p className="mt-3 line-clamp-1 font-medium leading-snug group-hover:text-forest">{shelf.name}</p>
      <p className="line-clamp-1 text-xs text-ink-soft">
        {owner?.name ?? `@${shelf.owner}`} · {n(shelf.bookIds.length)} {t("books", "বই")}
      </p>
    </Link>
  );
}

/** Cover + title + caption, for rails. */
export function CoverLink({ book, caption, width = "w-28" }: { book: Book; caption?: React.ReactNode; width?: string }) {
  return (
    <Link href={bookHref(book.id)} className={`group block shrink-0 rounded-lg ${width}`}>
      <span className="block transition-transform duration-200 group-hover:-translate-y-0.5">
        <BookCover book={book} fill />
      </span>
      <span className="mt-2 block line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{book.title}</span>
      {caption && <span className="block line-clamp-1 text-xs text-ink-soft">{caption}</span>}
    </Link>
  );
}
