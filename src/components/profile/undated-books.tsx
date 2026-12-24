"use client";

// "Date not known": the end of "Books read" on a profile (D-092). Most books were read long before Boi-O.

import { useEffect, useState } from "react";
import { ensureBooks } from "@/components/book-loader";
import { useNum, useT } from "@/components/i18n";
import { ShelfGrid } from "@/components/profile/bookshelf";
import { useRead } from "@/components/social/use-read";
import { useToast } from "@/components/toast";
import { Button } from "@/components/ui";
import { UNDATED_PAGE, type UndatedBook, type UndatedPage } from "@/lib/reader-match";

function Group({ items, total, more, busy, mine }: { items: UndatedBook[]; total: number; more?: () => void; busy?: boolean; mine?: boolean }) {
  const t = useT();
  const num = useNum();
  const [, redraw] = useState(0);
  const key = items.map((i) => i.bookId).join(",");
  useEffect(() => {
    let gone = false;
    if (key) void ensureBooks(key.split(",")).then((added) => added && !gone && redraw((n) => n + 1));
    return () => {
      gone = true;
    };
  }, [key]);
  if (!items.length) return null;
  const label = t("Date not known", "তারিখ জানা নেই");
  return (
    <section aria-label={label} className="mt-6 first:mt-0">
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-soft">
        {label} <span className="font-normal tabular-nums">· {num(total)}</span>
      </h3>
      <ShelfGrid items={items.map((i) => ({ id: i.bookId, rating: i.rating }))} caption="rating" mine={mine} />
      {more && (
        <Button variant="outline" className="mx-auto mt-5 flex" disabled={busy} onClick={more}>
          {t("Show more", "আরও দেখুন")}
        </Button>
      )}
    </section>
  );
}

/** Mine: all of them are here already. */
export function MyUndatedBooks({ items }: { items: UndatedBook[] }) {
  const [shown, setShown] = useState(UNDATED_PAGE);
  return <Group items={items.slice(0, shown)} total={items.length} more={items.length > shown ? () => setShown((n) => n + UNDATED_PAGE) : undefined} mine />;
}

/** Someone else's: asked for a page at a time. `none`: shown when there are none. Key it by handle. */
export function TheirUndatedBooks({ handle, none = null }: { handle: string; none?: React.ReactNode }) {
  const t = useT();
  const toast = useToast();
  const url = `/api/readers/${encodeURIComponent(handle)}/undated`;
  const { data, failed, retry } = useRead<UndatedPage>(url);
  const [later, setLater] = useState<UndatedPage[]>([]);
  const [busy, setBusy] = useState(false);
  if (failed)
    return (
      <Button variant="outline" className="mx-auto mt-5 flex" onClick={retry}>
        {t("Try again", "আবার চেষ্টা করুন")}
      </Button>
    );
  if (!data) return <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="mt-6 h-24 rounded-2xl bg-surface-2 motion-safe:animate-pulse" />;
  if (!data.books.length) return none;
  const pages = [data, ...later];
  const more = async () => {
    setBusy(true);
    const next = await fetch(`${url}?page=${pages.length}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<UndatedPage>) : null))
      .catch(() => null);
    setBusy(false);
    if (next) setLater((l) => [...l, next]);
    else toast(t("Could not load. Try again.", "লোড হয়নি। আবার চেষ্টা করুন।"), "error");
  };
  // A book they changed between two pages can come twice.
  const items = [...new Map(pages.flatMap((p) => p.books).map((b) => [b.bookId, b])).values()];
  return <Group items={items} total={data.total} more={pages[pages.length - 1].more ? () => void more() : undefined} busy={busy} />;
}
