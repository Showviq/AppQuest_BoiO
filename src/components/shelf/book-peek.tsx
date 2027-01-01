"use client";

import { By, Title } from "@/components/names";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { useEffect } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { IconButton, buttonClass } from "@/components/ui";
import { bookHref } from "@/lib/links";
import type { Book } from "@/lib/mock-data";

/** One book of a shelf, taken out: cover, title, author, why it is here. Arrows go through the shelf. */
export function BookPeek({ books, notes, at, onMove }: { books: Book[]; notes: Record<string, string>; at: string | null; onMove: (id: string | null) => void }) {
  const t = useT();
  const n = useNum();
  const i = books.findIndex((b) => b.id === at);
  const b = books[i];
  useEffect(() => {
    if (i < 0) return;
    const key = (e: KeyboardEvent) => {
      const next = e.key === "ArrowLeft" ? books[i - 1] : e.key === "ArrowRight" ? books[i + 1] : undefined;
      if (next) onMove(next.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [i, books, onMove]);
  return (
    <Sheet open={Boolean(b)} onClose={() => onMove(null)} title={b ? `${n(i + 1)} / ${n(books.length)}` : ""}>
      {b && (
        <div className="flex flex-col items-center text-center">
          <div className="flex w-full items-center justify-between">
            <IconButton label={t("Previous book", "আগের বই")} disabled={i === 0} onClick={() => onMove(books[i - 1].id)}>
              <ChevronLeft size={22} aria-hidden />
            </IconButton>
            <Link href={bookHref(b.id)} key={b.id} className="pop w-40 rounded-md" tabIndex={-1} aria-hidden>
              <BookCover book={b} fill />
            </Link>
            <IconButton label={t("Next book", "পরের বই")} disabled={i === books.length - 1} onClick={() => onMove(books[i + 1].id)}>
              <ChevronRight size={22} aria-hidden />
            </IconButton>
          </div>
          <h3 className="mt-4 break-words font-serif text-2xl leading-snug"><Title b={b} /></h3>
          <p className="text-ink-soft"><By b={b} /></p>
          {notes[b.id] && <p className="mt-4 w-full whitespace-pre-line break-words rounded-2xl bg-surface-2 px-4 py-3 leading-relaxed">{notes[b.id]}</p>}
          <Link href={bookHref(b.id)} className={buttonClass("primary", "md", "mt-5 w-full")}>
            {t("See book", "বইটি দেখুন")} <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      )}
    </Sheet>
  );
}
