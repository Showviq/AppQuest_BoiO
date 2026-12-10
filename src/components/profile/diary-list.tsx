"use client";

// Diary on a profile (D-027): dated public logs, newest first, grouped by month (Letterboxd).

import { RotateCcw } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { Stars } from "@/components/stars";
import { getBook } from "@/lib/mock-data";

export type DiaryItem = { id: string; bookId: string; date: string; rating?: number; review?: boolean; reread?: boolean; href: string };

export function DiaryList({ items }: { items: DiaryItem[] }) {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const locale = lang === "bn" ? "bn-BD" : "en-GB";
  const dated = items.filter((i) => i.date).sort((a, b) => b.date.localeCompare(a.date));
  const months = new Map<string, DiaryItem[]>();
  for (const i of dated) {
    const k = i.date.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), i]);
  }
  return (
    <div className="flex flex-col gap-5">
      {[...months].map(([month, list]) => (
        <section key={month} aria-label={month}>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {new Date(`${month}-01T00:00`).toLocaleDateString(locale, { month: "long", year: "numeric" })}
          </h3>
          <ul className="divide-y divide-line">
            {list.map((i) => {
              const b = getBook(i.bookId);
              if (!b) return null;
              return (
                <li key={i.id}>
                  <Link href={i.href} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
                    <span className="w-8 shrink-0 text-center font-display text-xl font-extrabold tabular-nums">{num(Number(i.date.slice(8, 10)))}</span>
                    <span className="w-9 shrink-0">
                      <BookCover book={b} size="sm" fill />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif">{b.title}</span>
                      <span className="flex items-center gap-2 text-xs text-ink-soft">
                        {i.rating ? <Stars value={i.rating} size={11} /> : null}
                        {i.review && t("Review", "রিভিউ")}
                        {i.reread && <RotateCcw size={12} aria-label={t("Reread", "আবার পড়া")} />}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
