"use client";

// Book page "What readers say": Reviews | Highlights (with counts), sorted Popular (hearts) or
// Recent, the last sort remembered on the device. Top 5, then Show more (+10), and See all →
// the full list (/book/<slug>/reviews or Readers' highlights filtered to the book).

import { Highlighter, MessageSquareText, PenLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { HighlightCard, HighlightForm } from "@/components/highlights/highlight-ui";
import { isPublic, useHighlights, useVisibleHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { type AnyLog, ReviewCard } from "@/components/log/review-card";
import { Sheet } from "@/components/sheet";
import { useHearts } from "@/components/social/hearts";
import { Button, EmptyState, cn } from "@/components/ui";
import { type HeartKind } from "@/lib/mock/hearts";

export type SaySort = "popular" | "recent";
const SORT_KEY = "boio-say-sort";
const FIRST = 5;
const MORE = 10;

/** Popular | Recent, remembered per device (read after mount, so hydration is stable). */
export function useSaySort(initial?: SaySort) {
  const [sort, setSort] = useState<SaySort>(initial ?? "popular");
  useEffect(() => {
    if (initial) return;
    try {
      const v = localStorage.getItem(SORT_KEY);
      if (v === "popular" || v === "recent") setSort(v);
    } catch {}
  }, [initial]);
  const change = (v: SaySort) => {
    setSort(v);
    try {
      localStorage.setItem(SORT_KEY, v);
    } catch {}
  };
  return [sort, change] as const;
}

/** Sort helper shared by the book page and the full lists. */
export function useSorted() {
  const { count } = useHearts();
  return <T extends { id: string }>(list: T[], kind: HeartKind, sort: SaySort, time: (x: T) => number) =>
    [...list].sort((a, b) => (sort === "popular" ? count(kind, b.id) - count(kind, a.id) : 0) || time(b) - time(a));
}

export const reviewTime = (r: AnyLog & { created?: number }) => (r.date ? Date.parse(r.date) : r.created ?? 0);

/** Segmented Popular | Recent. */
export function SortToggle({ value, onChange }: { value: SaySort; onChange: (v: SaySort) => void }) {
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("Sort", "সাজান")} className="inline-flex rounded-full border border-line bg-surface p-0.5">
      {(
        [
          ["popular", t("Popular", "জনপ্রিয়")],
          ["recent", t("Recent", "সাম্প্রতিক")],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn("h-8 rounded-full px-3 text-xs font-medium", value === v ? "bg-forest text-on-forest" : "text-ink-soft hover:text-ink")}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** `highlights` false (a reference work, lib/book-types.ts): reviews only, no Highlights tab. */
export function ReadersSay({ workId, workHref, reviews, onWrite, note, highlights = true }: { workId: string; workHref: string; reviews: AnyLog[]; onWrite: () => void; note?: string; highlights?: boolean }) {
  const t = useT();
  const num = useNum();
  const sorted = useSorted();
  const { mine, others } = useVisibleHighlights();
  const { highlights: myAll } = useHighlights();
  const [tab, setTab] = useState<"reviews" | "highlights">("reviews");
  const [sort, setSort] = useSaySort();
  const [shown, setShown] = useState(FIRST);
  const [adding, setAdding] = useState(false);

  const hls = [...mine, ...others].filter((h) => h.bookId === workId && isPublic(h));
  const myCount = myAll.filter((h) => h.bookId === workId).length;
  const list = tab === "reviews" ? sorted(reviews, "log", sort, reviewTime) : sorted(hls, "highlight", sort, (h) => h.created);
  const seeAll =
    tab === "reviews" ? `${workHref}/reviews?sort=${sort}` : `/highlights/browse?book=${encodeURIComponent(workId)}&sort=${sort}`;

  const tabBtn = (id: "reviews" | "highlights", label: string, n: number) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === id}
      onClick={() => {
        setTab(id);
        setShown(FIRST);
      }}
      className={cn("h-9 rounded-full px-4 text-sm font-medium", tab === id ? "bg-forest text-on-forest" : "text-ink-soft hover:text-ink")}
    >
      {label} <span className="tabular-nums opacity-80">{num(n)}</span>
    </button>
  );

  return (
    <section aria-labelledby="w-say" className="mt-8">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="w-say" className="font-display text-xl font-extrabold tracking-tight">
          {t("What readers say", "পাঠকেরা যা বলছেন")}
        </h2>
        {tab === "reviews" ? (
          <Button size="sm" variant="secondary" onClick={onWrite}>
            <PenLine size={15} aria-hidden /> {t("Review", "রিভিউ")}
          </Button>
        ) : (
          <Button size="sm" variant="secondary" onClick={() => setAdding(true)}>
            <Highlighter size={15} aria-hidden /> {t("Highlight", "হাইলাইট")}
          </Button>
        )}
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label={t("What readers say", "পাঠকেরা যা বলছেন")} className="inline-flex rounded-full border border-line bg-surface p-0.5">
          {tabBtn("reviews", t("Reviews", "রিভিউ"), reviews.length)}
          {highlights && tabBtn("highlights", t("Highlights", "হাইলাইট"), hls.length)}
        </div>
        {list.length > 1 && <SortToggle value={sort} onChange={(v) => { setSort(v); setShown(FIRST); }} />}
      </div>

      <div role="tabpanel">
        {list.length === 0 ? (
          tab === "reviews" ? (
            <EmptyState
              compact
              icon={MessageSquareText}
              title={t("Be the first to review", "প্রথম রিভিউটি লিখুন")}
              body={note}
              action={
                <Button size="sm" variant="secondary" onClick={onWrite}>
                  <PenLine size={16} aria-hidden /> {t("Write a review", "রিভিউ লিখুন")}
                </Button>
              }
            />
          ) : (
            <EmptyState compact icon={Highlighter} title={t("No highlights yet", "এখনো কোনো হাইলাইট নেই")} />
          )
        ) : tab === "reviews" ? (
          <div className="divide-y divide-line">
            {(list as AnyLog[]).slice(0, shown).map((r) => (
              <ReviewCard key={r.id} log={r} />
            ))}
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {hls.length > 0 &&
              (list as typeof hls).slice(0, shown).map((h) => (
                <li key={h.id}>
                  <HighlightCard h={h} showBook={false} />
                </li>
              ))}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {list.length > shown && (
          <Button variant="outline" size="sm" onClick={() => setShown((n) => n + MORE)}>
            {t("Show more", "আরও দেখুন")}
          </Button>
        )}
        {list.length > 0 && (
          <Link href={seeAll} className="text-sm font-medium text-forest hover:underline">
            {t("See all", "সব দেখুন")} · {num(list.length)}
          </Link>
        )}
        {tab === "highlights" && myCount > 0 && (
          <Link href={`/highlights?book=${encodeURIComponent(workId)}`} className="ml-auto inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline">
            <Highlighter size={14} aria-hidden /> {t(`Your highlights · ${myCount}`, `আপনার হাইলাইট · ${num(myCount)}`)}
          </Link>
        )}
      </div>

      <Sheet open={adding} onClose={() => setAdding(false)} title={t("New highlight", "নতুন হাইলাইট")}>
        {adding && <HighlightForm initialBookId={workId} onDone={() => setAdding(false)} />}
      </Sheet>
    </section>
  );
}
