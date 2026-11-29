"use client";

import { Lock } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useT } from "@/components/i18n";
import type { CustomShelf } from "@/components/library/shelves-store";
import { getBook } from "@/lib/mock-data";

/** First books of a shelf as overlapping covers (chosen cover book first). */
function stack(shelf: CustomShelf, n: number) {
  const ids = shelf.coverBookId ? [shelf.coverBookId, ...shelf.bookIds.filter((b) => b !== shelf.coverBookId)] : shelf.bookIds;
  return ids.slice(0, n).map(getBook).filter((b) => b !== undefined);
}

/** Shelf cover: stacked covers on the shelf colour, inside a kantha running stitch. */
export function ShelfTile({ shelf }: { shelf: CustomShelf }) {
  const covers = stack(shelf, 3);
  return (
    <div
      className="stitch relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl"
      style={{ background: shelf.color }}
    >
      {covers.length === 0 ? (
        <span aria-hidden className="h-1/2 w-1/4 rounded-[3px_8px_8px_3px] border-2 border-dashed border-white/40" />
      ) : (
        <div className="flex">
          {covers.map((b, i) => (
            <span
              key={b.id}
              className={i ? "-ml-6" : ""}
              style={{ zIndex: covers.length - i, transform: `translateY(${i * 4}px)` }}
            >
              <BookCover book={b} size="sm" />
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact list row for a shelf: stacked covers, name, count, lock if private. */
export function ShelfRow({ shelf, href, countLabel }: { shelf: CustomShelf; href: string; countLabel: string }) {
  const covers = stack(shelf, 3);
  const t = useT();
  return (
    <Link
      href={href}
      className="stitch card-hover group flex items-center gap-4 rounded-2xl bg-surface p-3 shadow-xs"
    >
      <span className="flex shrink-0" aria-hidden>
        {covers.length === 0 ? (
          <span className="h-[51px] w-[34px] rounded-[3px] opacity-60" style={{ background: shelf.color }} />
        ) : (
          covers.map((b, i) => (
            <span
              key={b.id}
              className={`h-[51px] w-[34px] rounded-[3px] ${i ? "-ml-3.5 shadow-[-2px_0_0_var(--surface)]" : ""}`}
              style={{ background: b.cover.bg, zIndex: covers.length - i }}
            />
          ))
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="flex min-w-0 items-center gap-1.5 font-semibold">
          <span className="truncate underline-offset-4 group-hover:underline">{shelf.name}</span>
          {!shelf.isPublic && <Lock size={13} className="shrink-0 text-ink-soft" role="img" aria-label={t("Private", "প্রাইভেট")} />}
        </span>
        <span className="text-xs tabular-nums text-ink-soft">{countLabel}</span>
      </span>
    </Link>
  );
}
