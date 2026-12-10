"use client";

// D-027: when the library moves an idle Reading book to Not finished, tell the reader once
// with a one-tap Undo. The same books are listed in Activity → You (see NotFinishedList).

import { BookX } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { useNum, useT } from "@/components/i18n";
import { NOT_FINISHED_AFTER_DAYS, useLibrary } from "@/components/library-store";
import { useToast } from "@/components/toast";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export function NotFinishedNotice() {
  const t = useT();
  const toast = useToast();
  const { notices, dismissNotices, resumeReading } = useLibrary();

  useEffect(() => {
    if (!notices.length) return;
    for (const id of notices) {
      const title = getBook(id)?.title ?? t("A book", "একটি বই");
      toast(t(`${title} moved to Not finished`, `${title} অসমাপ্ত-তে গেছে`), "info", {
        label: t("Undo", "ফেরান"),
        onClick: () => resumeReading(id),
      });
    }
    dismissNotices();
  }, [notices, dismissNotices, resumeReading, toast, t]);

  return null;
}

/** Recent automatic moves (last 14 days), for the Activity "You" tab. */
export function NotFinishedList() {
  const t = useT();
  const num = useNum();
  const { library, resumeReading } = useLibrary();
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
              onClick={() => resumeReading(id)}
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
