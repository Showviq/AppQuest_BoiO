"use client";

// A real-looking bookshelf: covers standing on a wooden plank with a kantha
// running stitch. Used for Owned (profile, /u/[handle], library) and Read (library).

import { CoverMenu } from "@/components/covers/cover-menu";
import { ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { BookCover } from "@/components/book-cover";
import { MyCover } from "@/components/library/my-cover";
import { useNum, useT } from "@/components/i18n";
import { Stars } from "@/components/stars";
import { cn } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

const plankStyle: React.CSSProperties = {
  background:
    "linear-gradient(to bottom, color-mix(in srgb, var(--marigold) 42%, var(--surface)), color-mix(in srgb, var(--marigold) 24%, var(--surface-2)))",
  boxShadow: "0 7px 10px -5px rgb(var(--shadow-tint) / 0.45)",
};
const stitchStyle: React.CSSProperties = {
  backgroundImage: "repeating-linear-gradient(90deg, currentColor 0 5px, transparent 5px 11px)",
};

/** The plank itself. Fills its container's width. */
export function Plank({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden className={cn("relative h-2.5", className)} style={plankStyle}>
      <span className="absolute inset-x-0 top-1 h-[1.5px] text-forest opacity-45" style={stitchStyle} />
    </div>
  );
}

/** One shelf that scrolls sideways. The plank runs under every cover and the empty space after. */
export function ShelfStrip({ ids, label, mine = false }: { ids: string[]; label: string; mine?: boolean }) {
  const Cover = mine ? MyCover : BookCover;
  const items = ids.map(getBook).filter((b) => b !== undefined);
  return (
    <div className="no-scrollbar -mx-4 overflow-x-auto px-4 lg:-mx-8 lg:px-8">
      <ul aria-label={label} className="relative flex w-max min-w-full pt-2">
        {items.map((b) => (
          <li key={b.id} className="w-[4.75rem] shrink-0 px-1.5 first:pl-2 sm:w-24">
            <Link href={bookHref(b.id)} className="block rounded-md">
              <Cover book={b} size="sm" fill />
            </Link>
          </li>
        ))}
        <li aria-hidden className="min-w-4 flex-1" />
        <li aria-hidden className="absolute inset-x-0 -bottom-2.5">
          <Plank className="rounded-sm" />
        </li>
      </ul>
      <div className="h-4" />
    </div>
  );
}

/** A wrapping bookcase: each row stands on its own plank, with an optional line under each book. */
export function ShelfGrid({
  items,
  caption,
  mine = false,
}: {
  items: { id: string; rating?: number; note?: React.ReactNode }[];
  caption?: "rating" | "note";
  /** My own books: the covers of my copies. */
  mine?: boolean;
}) {
  const Cover = mine ? MyCover : BookCover;
  return (
    <ul className="grid grid-cols-4 gap-y-4 sm:grid-cols-6 lg:grid-cols-7">
      {items.map(({ id, rating, note }) => {
        const b = getBook(id);
        if (!b) return null;
        return (
          <li key={id} className="flex min-w-0 flex-col">
            <CoverMenu book={b} className="mx-1.5 mt-2 sm:mx-2">
              <Link href={bookHref(id)} className="block rounded-md">
                <Cover book={b} size="sm" fill />
              </Link>
            </CoverMenu>
            <Plank />
            {caption && (
              <span className="mt-2 flex h-4 items-center justify-center truncate px-1 text-2xs text-ink-soft">
                {caption === "rating" ? rating ? <Stars value={rating} size={10} /> : null : note}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "Owned" section for profiles: title, count, See all, and a single scrolling shelf. */
export function OwnedSection({
  ids,
  href,
  onSeeAll,
  empty,
  mine,
}: {
  ids: string[];
  href?: string;
  onSeeAll?: () => void;
  empty?: React.ReactNode;
  mine?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const seeAll = (
    <>
      {t("See all", "সব দেখুন")} <ChevronRight size={14} aria-hidden />
    </>
  );
  const seeAllClass = "-mr-2 inline-flex h-9 items-center gap-0.5 rounded-full px-3 text-sm font-medium text-forest transition-colors hover:bg-forest-soft";
  return (
    <section aria-labelledby="owned-shelf" className="mt-8">
      <div className="mb-1 flex items-center justify-between gap-3">
        <h2 id="owned-shelf" className="font-display text-xs font-extrabold uppercase tracking-[0.15em] text-ink-soft">
          {t("Owned", "নিজের কপি")} <span className="font-semibold tabular-nums">· {num(ids.length)}</span>
        </h2>
        {ids.length > 0 &&
          (href ? (
            <Link href={href} className={seeAllClass}>
              {seeAll}
            </Link>
          ) : onSeeAll ? (
            <button type="button" onClick={onSeeAll} aria-haspopup="dialog" className={seeAllClass}>
              {seeAll}
            </button>
          ) : null)}
      </div>
      {ids.length > 0 ? <ShelfStrip mine={mine} ids={ids} label={t("Owned books", "নিজের কপি")} /> : empty}
    </section>
  );
}
