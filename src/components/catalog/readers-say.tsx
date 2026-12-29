"use client";

// Book page "What readers say": Reviews | Highlights (with counts), sorted Popular (hearts) or
// Recent, the last sort remembered on the device. Top 5, then Show more (+10), and See all →
// the full list (/book/<slug>/reviews or Readers' highlights filtered to the book).

import { Highlighter, MessageSquareText, PenLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { HighlightCard, HighlightForm } from "@/components/highlights/highlight-ui";
import { isPublic, useHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { type AnyLog, ReviewCard } from "@/components/log/review-card";
import { Sheet } from "@/components/sheet";
import { usePaged } from "@/components/social/paged-store";
import { highlightsOf, logsOf } from "@/components/social/use-items";
import { SkeletonCards } from "@/components/auto-more";
import { Button, EmptyState, cn } from "@/components/ui";
import { COUNT_MAX, type Browse } from "@/lib/activity";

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

/**
 * One book's reviews or highlights by others, a page at a time (GET /api/browse), for the book page and the full
 * list. `total` stays while the other order is loading, so the number doesn't blink.
 */
export function useBookList(kind: Browse["kind"], workId: string, sort: SaySort) {
  const list = usePaged(`/api/browse?kind=${kind}&sort=${sort}&book=${encodeURIComponent(workId)}`);
  const last = useRef(0);
  useEffect(() => {
    if (list.total !== undefined) last.current = list.total;
  });
  return { ...list, total: list.total ?? last.current };
}

/** "214", or "1000+" where the counting stops. */
export function useCountText() {
  const num = useNum();
  return (mine: number, others: number) => num(mine + others) + (others >= COUNT_MAX ? "+" : "");
}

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

/** What the book's type takes (lib/book-types.ts): a reference work has reviews only, a study book highlights only. */
export function ReadersSay({ workId, workHref, mine, onWrite, note, reviews: canReview = true, highlights = true }: { workId: string; workHref: string; /** My own reviews of it: they come first. */ mine: AnyLog[]; onWrite: () => void; note?: string; reviews?: boolean; highlights?: boolean }) {
  const t = useT();
  const num = useNum();
  const countText = useCountText();
  const { highlights: myAll } = useHighlights();
  const [tab, setTab] = useState<"reviews" | "highlights">(canReview ? "reviews" : "highlights");
  const [sort, setSort] = useSaySort();
  const [shown, setShown] = useState(FIRST);
  const [adding, setAdding] = useState(false);

  const reviews = useBookList("reviews", workId, sort);
  const marked = useBookList("highlights", workId, sort);
  const mineOfBook = myAll.filter((h) => h.bookId === workId);
  const myCount = mineOfBook.length;
  // Mine first, from what this browser holds: one I add or change shows at once. The server's list has them too.
  const myMarks = mineOfBook.filter(isPublic);
  const logs: AnyLog[] = [...mine, ...logsOf(reviews.items)];
  const hls = [...myMarks, ...highlightsOf(marked.items).filter((h) => h.handle !== "me")];
  const now = tab === "reviews" ? reviews : marked;
  const have = tab === "reviews" ? logs.length : hls.length;
  const showMore = () => {
    setShown((n) => n + MORE);
    if (have < shown + 2 * MORE) now.more();
  };
  const seeAll =
    tab === "reviews" ? `${workHref}/reviews?sort=${sort}` : `/highlights/browse?book=${encodeURIComponent(workId)}&sort=${sort}`;

  const tabBtn = (id: "reviews" | "highlights", label: string, n: string) => (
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
      {label} <span className="tabular-nums opacity-80">{n}</span>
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
          {canReview && tabBtn("reviews", t("Reviews", "রিভিউ"), countText(mine.length, reviews.total))}
          {highlights && tabBtn("highlights", t("Highlights", "হাইলাইট"), countText(myMarks.length, marked.total))}
        </div>
        {(have > 1 || !now.ready) && <SortToggle value={sort} onChange={(v) => { setSort(v); setShown(FIRST); }} />}
      </div>

      <div role="tabpanel">
        {have === 0 && !now.ready && !now.failed ? (
          <SkeletonCards rows={2} />
        ) : have === 0 && now.failed ? (
          <Button variant="outline" size="sm" className="mx-auto flex" onClick={now.retry}>
            {t("Try again", "আবার চেষ্টা করুন")}
          </Button>
        ) : have === 0 ? (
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
            {logs.slice(0, shown).map((r) => (
              <ReviewCard key={r.id} log={r} />
            ))}
          </div>
        ) : (
          <ul className="flex flex-col gap-3">
            {hls.slice(0, shown).map((h) => (
              <li key={h.id}>
                <HighlightCard h={h} showBook={false} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        {(have > shown || now.next) && (
          <Button variant="outline" size="sm" disabled={have <= shown && now.busy} onClick={showMore}>
            {t("Show more", "আরও দেখুন")}
          </Button>
        )}
        {have > 0 && (
          <Link href={seeAll} className="text-sm font-medium text-forest hover:underline">
            {t("See all", "সব দেখুন")} · {tab === "reviews" ? countText(mine.length, reviews.total) : countText(myMarks.length, marked.total)}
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
