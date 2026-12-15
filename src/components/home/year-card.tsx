"use client";

// Year in Books (D-028): a special feature in the side nav on wide screens, on Home on phones (D-059),
// a card in December and January only (Bangladesh date, read
// after mount so the server render agrees), opening the story cards at /year/<year>.

import { ChevronRight, Sparkles } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useToday } from "@/components/clock";
import { useFmt, useNum, useT } from "@/components/i18n";
import { YEARS, recapYear, yearReview } from "@/components/year/data";

/** Renders nothing outside December/January, before mount, or for a year without a recap. */
export function YearInBooksCard({ compact = false }: { compact?: boolean }) {
  const t = useT();
  const n = useNum();
  const fmt = useFmt();
  const year = recapYear(useToday());
  if (year === null || !YEARS.includes(year)) return null;
  const r = yearReview(year);
  const y = n(year);

  if (compact)
    return (
      <Link
        href={`/year/${year}`}
        className="stitch group relative block overflow-hidden rounded-2xl p-4 text-[#eef0e8] shadow-sm"
        style={{ background: "radial-gradient(120% 120% at 100% 0%, #1f3b4d 0%, #0e161d 60%)" }}
      >
        <p className="inline-flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-[0.16em] text-[#dccb68]">
          <Sparkles size={12} aria-hidden /> {t("Year in Books", "বইয়ের বছর")}
        </p>
        <p className="mt-1 font-display text-lg font-extrabold leading-tight">{t(`Your ${y} in books`, `আপনার ${y}, বইয়ে বইয়ে`)}</p>
        <p className="mt-0.5 text-xs opacity-80">
          {t(`${r.booksRead} books · ${fmt.num(r.pages)} pages`, `${n(r.booksRead)}টি বই · ${fmt.num(r.pages)} পাতা`)}
        </p>
        <span className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-[#dccb68] group-hover:underline">
          {t("Watch your recap", "দেখুন")} <ChevronRight size={15} aria-hidden />
        </span>
      </Link>
    );

  return (
    <Link
      href={`/year/${year}`}
      className="stitch group relative flex items-center gap-4 overflow-hidden rounded-3xl p-5 text-[#eef0e8] shadow-sm"
      style={{ background: "radial-gradient(120% 120% at 100% 0%, #1f3b4d 0%, #0e161d 60%)" }}
    >
      <div className="min-w-0 flex-1">
        <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-[#dccb68]">
          <Sparkles size={14} aria-hidden /> {t("Year in Books", "বইয়ের বছর")}
        </p>
        <h2 className="mt-1 font-display text-2xl font-extrabold leading-tight tracking-tight">
          {t(`Your ${y} in books`, `আপনার ${y}, বইয়ে বইয়ে`)}
        </h2>
        <p className="mt-1 text-sm opacity-80">
          {t(`${r.booksRead} books · ${fmt.num(r.pages)} pages`, `${n(r.booksRead)}টি বই · ${fmt.num(r.pages)} পাতা`)}
        </p>
        <span className="mt-3 inline-flex h-9 items-center gap-1 rounded-full bg-[#dccb68] px-4 text-sm font-semibold text-[#0e161d] group-hover:brightness-95">
          {t("Watch your recap", "দেখুন")} <ChevronRight size={16} aria-hidden />
        </span>
      </div>
      <div className="flex shrink-0 -space-x-8" aria-hidden>
        {r.shelf.slice(0, 3).map((b, k) => (
          <span key={b.id} className="w-16" style={{ transform: `rotate(${(k - 1) * 8}deg) translateY(${k === 1 ? -4 : 4}px)` }}>
            <BookCover book={b} size="sm" fill />
          </span>
        ))}
      </div>
    </Link>
  );
}
