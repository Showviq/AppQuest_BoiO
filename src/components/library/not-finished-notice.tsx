"use client";

// D-027: when the library moves an idle Reading book to Not finished, tell the reader once
// with a one-tap Undo. The same books are listed in Activity → You (see NotFinishedList).

import { BookX } from "lucide-react";
import Link from "@/components/link";
import { useEffect } from "react";
import { useNum, useT } from "@/components/i18n";
import { NOT_FINISHED_AFTER_DAYS, askStillReading, useLibrary } from "@/components/library-store";
import { useReading } from "@/components/library/use-reading";
import { capsOf } from "@/lib/book-types";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export function NotFinishedNotice() {
  const t = useT();
  const num = useNum();
  const { library, notices, dismissNotices } = useLibrary();
  const { undoable } = useReading();

  useEffect(() => {
    if (!notices.length) return;
    const [{ bookId, undo }] = notices;
    const days = num(NOT_FINISHED_AFTER_DAYS);
    const title = getBook(bookId)?.title ?? t("A book", "একটি বই");
    if (notices.length > 1)
      // One message for all of them: each is in Activity → You too, with its own Undo.
      undoable(
        "idle",
        t(`${notices.length} books moved to Not finished: ${days} days without a page`, `${num(notices.length)}টি বই অসমাপ্ত-তে গেছে: ${days} দিন পড়া হয়নি`),
        () => notices.map((n) => n.undo()).some(Boolean),
      );
    else if (library[bookId]?.shelf === "read") undoable(bookId, t(`${title}: re-reading stopped after ${days} days without a page`, `${title}: ${days} দিন পড়া হয়নি, তাই আবার পড়া থামল`), undo);
    else undoable(bookId, t(`${title} moved to Not finished: ${days} days without a page`, `${title} অসমাপ্ত-তে গেছে: ${days} দিন পড়া হয়নি`), undo);
    dismissNotices();
  }, [library, notices, dismissNotices, undoable, t, num]);

  return null;
}

/**
 * "Still reading?" for Reading books idle STILL_READING_AFTER_DAYS (owner revision of D-027):
 * Keep reading restarts the clock; Not finished moves it now. Library and Home show it.
 */
export function StillReadingPrompt({ className = "" }: { className?: string }) {
  const t = useT();
  const go = useReading();
  const { library } = useLibrary();
  const idle = Object.entries(library).filter(([id, e]) => askStillReading(e) && capsOf(getBook(id)?.type).shared);
  if (!idle.length) return null;
  return (
    <ul className={`flex flex-col gap-2 ${className}`} aria-label={t("Still reading?", "এখনো পড়ছেন?")}>
      {idle.slice(0, 2).map(([id]) => {
        const title = getBook(id)?.title ?? id;
        return (
          <li key={id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-line bg-surface p-3 text-sm shadow-xs">
            <span className="min-w-0 flex-1">
              {t("Still reading", "এখনো পড়ছেন")}{" "}
              <Link href={bookHref(id)} className="font-serif font-medium hover:underline">
                {title}
              </Link>
              ?
            </span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => go.keep(id)}
                className="h-9 rounded-full bg-forest-soft px-3 font-semibold text-forest hover:brightness-95"
              >
                {t("Keep reading", "পড়ছি")}
              </button>
              <button
                type="button"
                onClick={() => go.stop(id)}
                className="h-9 rounded-full border border-line-strong px-3 font-medium hover:bg-surface-2"
              >
                {t("Not finished", "অসমাপ্ত")}
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** Recent automatic moves (last 14 days), for the Activity "You" tab. */
export function NotFinishedList() {
  const t = useT();
  const num = useNum();
  const go = useReading();
  const { library } = useLibrary();
  const since = Date.now() - 14 * 86_400_000;
  const moved = Object.entries(library)
    .filter(([, e]) => e.shelf === "dnf" && (e.autoNotFinishedAt ?? 0) > since)
    .sort(([, a], [, b]) => (b.autoNotFinishedAt ?? 0) - (a.autoNotFinishedAt ?? 0));
  if (!moved.length) return null;
  return (
    <ul className="mb-4 flex flex-col gap-2">
      {moved.map(([id]) => {
        const b = getBook(id);
        return (
          <li key={id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-gold-soft text-gold">
              <BookX size={18} aria-hidden />
            </span>
            <p className="min-w-0 flex-1 text-sm">
              <Link href={bookHref(id)} className="font-serif font-medium hover:underline">
                {b?.title ?? id}
              </Link>{" "}
              <span className="text-ink-soft">
                {t(`→ Not finished · ${NOT_FINISHED_AFTER_DAYS} days idle`, `→ অসমাপ্ত · ${num(NOT_FINISHED_AFTER_DAYS)} দিন অগ্রগতি নেই`)}
              </span>
            </p>
            <button
              type="button"
              onClick={() => go.start(id)}
              className="h-9 shrink-0 rounded-full border border-line-strong px-3 text-sm font-semibold hover:bg-surface-2"
            >
              {t("Undo", "ফেরান")}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
