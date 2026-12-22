"use client";

// Numbered pages under a long list: ‹ 1 … 4 [5] 6 … 312 ›. With `href` the pages are links (in the
// URL: shareable, Back works); with `onPage` they are buttons, for a list inside a tab.

import { ChevronLeft, ChevronRight } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { useNum, useT } from "@/components/i18n";
import { Spinner, cn } from "@/components/ui";
import { groupNum } from "@/lib/dates";

/** Page numbers to show; null is a gap. `last` unknown (a search is not counted): up to the next page. */
export function pageItems(page: number, last: number): (number | null)[] {
  const near = [1, page - 1, page, page + 1, last].filter((n) => n >= 1 && n <= last);
  const list = [...new Set(near)].sort((a, b) => a - b);
  return list.flatMap((n, i) => {
    const gap = i ? n - list[i - 1] : 1;
    // A gap of one page is that page, not dots.
    return gap === 2 ? [n - 1, n] : gap > 2 ? [null, n] : [n];
  });
}

/** The label of a page link, or a spinner while that page loads. */
function Label({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return pending ? <Spinner size={16} /> : children;
}

const item =
  "inline-flex h-11 min-w-9 items-center justify-center rounded-full px-1.5 text-sm font-medium tabular-nums transition-colors sm:min-w-11 sm:px-2";

export function Pager({
  page,
  pages,
  hasMore,
  href,
  onPage,
  busy = false,
}: {
  page: number;
  /** Number of pages, when the list was counted. */
  pages?: number;
  hasMore: boolean;
  busy?: boolean;
} & ({ href: (page: number) => string; onPage?: undefined } | { href?: undefined; onPage: (page: number) => void })) {
  const t = useT();
  const num = useNum();
  const last = pages ?? (hasMore ? page + 1 : page);
  if (last <= 1) return null;

  const go = (n: number, label: string, children: React.ReactNode, rel?: "prev" | "next") => {
    const cls = cn(item, "text-forest hover:bg-surface-2");
    return href ? (
      <Link href={href(n)} rel={rel} prefetch={false} aria-label={label} className={cls}>
        <Label>{children}</Label>
      </Link>
    ) : (
      <button type="button" onClick={() => onPage(n)} disabled={busy} aria-label={label} className={cn(cls, "disabled:opacity-50")}>
        {children}
      </button>
    );
  };
  const off = cn(item, "text-ink-soft opacity-40");

  return (
    <nav aria-label={t("Pages", "পাতা")} className="mt-6">
      <ul className="flex items-center justify-center gap-0.5 sm:gap-1">
        <li>
          {page > 1 ? (
            go(page - 1, t("Previous page", "আগের পাতা"), <ChevronLeft size={18} aria-hidden />, "prev")
          ) : (
            <span aria-hidden className={off}>
              <ChevronLeft size={18} />
            </span>
          )}
        </li>
        {pageItems(page, last).map((n, i) => (
          <li key={n ?? `gap-${i}`}>
            {n === null ? (
              <span aria-hidden className="px-0.5 text-ink-soft">
                …
              </span>
            ) : n === page ? (
              <span aria-current="page" className={cn(item, "bg-forest text-on-forest")}>
                {num(groupNum(n))}
              </span>
            ) : (
              go(n, t(`Page ${n}`, `পাতা ${num(n)}`), num(groupNum(n)))
            )}
          </li>
        ))}
        <li>
          {page < last ? (
            go(page + 1, t("Next page", "পরের পাতা"), <ChevronRight size={18} aria-hidden />, "next")
          ) : (
            <span aria-hidden className={off}>
              <ChevronRight size={18} />
            </span>
          )}
        </li>
      </ul>
    </nav>
  );
}
