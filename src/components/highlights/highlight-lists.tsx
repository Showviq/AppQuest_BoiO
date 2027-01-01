"use client";

// Shared pieces of the highlight lists (Browse, Library > Highlights): URL-backed filters,
// the book filter chip and the by-book grouping.

import { BookOpen, X } from "lucide-react";
import Link from "@/components/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BookCover } from "@/components/book-cover";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import type { Highlight } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { Chip } from "@/components/ui";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";

/** Read and write list filters in the URL (replace, so Back leaves the page, not each filter). */
export function useQueryState() {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    const qs = next.toString();
    router.replace(qs ? `${path}?${qs}` : path, { scroll: false });
  };
  return { get: (k: string) => params.get(k), set };
}

/** "Book" button, or the chosen book with a clear (X). */
export function BookFilter({ book, onOpen, onClear }: { book?: string; onOpen: () => void; onClear: () => void }) {
  const t = useT();
  if (!book)
    return (
      <Chip onClick={onOpen}>
        <BookOpen size={15} aria-hidden /> {t("Book", "বই")}
      </Chip>
    );
  return (
    <span className="inline-flex h-9 max-w-full items-center gap-1 rounded-full border border-forest bg-forest pl-4 pr-1 text-sm font-medium text-on-forest">
      <button type="button" onClick={onOpen} className="min-w-0 truncate font-serif">
        {book}
      </button>
      <button type="button" onClick={onClear} aria-label={t("Clear book filter", "বইয়ের ফিল্টার সরান")} className="grid size-7 shrink-0 place-items-center rounded-full hover:bg-on-forest/15">
        <X size={15} aria-hidden />
      </button>
    </span>
  );
}

/** Highlights grouped under book headers (cover, title, count), groups in list order. */
export function ByBook({ list, counts, byPage = false }: { list: Highlight[]; counts: Map<string, number>; byPage?: boolean }) {
  const t = useT();
  const num = useNum();
  const groups = new Map<string, Highlight[]>();
  for (const h of list) groups.set(h.bookId, [...(groups.get(h.bookId) ?? []), h]);
  return (
    <div className="flex flex-col gap-8">
      {[...groups].map(([id, hs]) => {
        const b = getBook(id);
        const items = byPage ? [...hs].sort((a, c) => (a.page ?? 1e9) - (c.page ?? 1e9)) : hs;
        return (
          <section key={id} aria-label={b?.title ?? id}>
            <Link href={bookHref(id)} className="mb-3 flex items-center gap-3 hover:opacity-90">
              {b && (
                <span className="w-9 shrink-0">
                  <BookCover book={b} size="sm" fill />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-lg leading-tight">{b?.title ?? id}</span>
                <span className="text-xs text-ink-soft">{t(`${counts.get(id) ?? hs.length} highlights`, `${num(counts.get(id) ?? hs.length)}টি হাইলাইট`)}</span>
              </span>
            </Link>
            <ul className="flex flex-col gap-3">
              {items.map((h) => (
                <li key={h.id}>
                  <HighlightCard h={h} showBook={false} />
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
