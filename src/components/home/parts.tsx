"use client";

// Small building blocks shared by Home, Discover, Search and entity pages.

import { CoverMenu } from "@/components/covers/cover-menu";
import { Title } from "@/components/names";
import { ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import type { Book } from "@/lib/mock-data";
import { useWho } from "@/components/social/readers-store";
import { bookHref } from "@/lib/links";
import { type CoverShelf, ShelfCover } from "@/components/shelf/shelf-cover";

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

export type ShelfTileData = CoverShelf & { id: string; owner: string; saves?: number };

/** Shelf card: its cover, name, owner, book count. */
export function ShelfTile({ shelf, href }: { shelf: ShelfTileData; href: string }) {
  const t = useT();
  const n = useNum();
  const owner = useWho(shelf.owner);
  return (
    <Link href={href} className="group block rounded-2xl">
      <ShelfCover shelf={shelf} className="shadow-xs transition-transform duration-200 group-hover:-translate-y-0.5" />
      <p className="mt-2 line-clamp-1 font-medium leading-snug group-hover:text-forest">{shelf.name}</p>
      <p className="line-clamp-1 text-xs text-ink-soft">
        {owner?.name ?? `@${shelf.owner}`} · {n(shelf.bookIds.length)} {t("books", "বই")}
      </p>
    </Link>
  );
}

/** Cover + title + caption, for rails. */
export function CoverLink({ book, caption, width = "w-28" }: { book: Book; caption?: React.ReactNode; width?: string }) {
  return (
    <CoverMenu book={book} className={`shrink-0 ${width}`}>
    <Link href={bookHref(book.id)} className="group block rounded-lg">
      <span className="block transition-transform duration-200 group-hover:-translate-y-0.5">
        <BookCover book={book} fill />
      </span>
      <span className="mt-2 block line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline"><Title b={book} /></span>
      {caption && <span className="block line-clamp-1 text-xs text-ink-soft">{caption}</span>}
    </Link>
    </CoverMenu>
  );
}
