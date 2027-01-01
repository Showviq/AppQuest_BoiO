"use client";

// On someone's profile (D-081): books we've both read, with both ratings, and books they loved that I
// haven't read. Rails of small covers; tap "All" for the rest. Nothing to compare = nothing shown.

import { ChevronRight } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ensureBooks } from "@/components/book-loader";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useRead } from "@/components/social/use-read";
import { Rail } from "@/components/ui";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";
import type { TasteCompare as Taste } from "@/lib/reader-match";

type Item = { book: Book; lines: [label: string | null, rating?: number][] };
const RAIL = 12;

function Tile({ x }: { x: Item }) {
  const num = useNum();
  return (
    <Link href={bookHref(x.book.id)} className="block rounded-lg" title={x.book.title}>
      <span className="block transition-transform duration-200 hover:-translate-y-0.5">
        <BookCover book={x.book} size="sm" fill />
      </span>
      <span className="mt-1.5 block text-xs leading-snug">
        {x.lines.map(([label, rating], i) => (
          <span key={i} className="flex justify-between gap-1 tabular-nums">
            {label && <span className="truncate text-ink-soft">{label}</span>}
            <span className="shrink-0 font-medium">
              {rating ? (
                <>
                  <span className="text-gold" aria-hidden>
                    ★
                  </span>{" "}
                  {num(rating)}
                </>
              ) : (
                "–"
              )}
            </span>
          </span>
        ))}
      </span>
    </Link>
  );
}

export function TasteCompare({ handle }: { handle: string }) {
  const t = useT();
  const num = useNum();
  const { data } = useRead<Taste>(`/api/readers/${encodeURIComponent(handle)}/taste`);
  const [open, setOpen] = useState<"both" | "loved" | null>(null);
  const [, redraw] = useState(0);

  useEffect(() => {
    if (!data) return;
    let gone = false;
    void ensureBooks([...data.both, ...data.loved].map((x) => x.bookId)).then((added) => added && !gone && redraw((n) => n + 1));
    return () => {
      gone = true;
    };
  }, [data]);

  if (!data) return null;
  const items = <T extends { bookId: string }>(list: T[], lines: (x: T) => Item["lines"]): Item[] =>
    list.flatMap((x) => {
      const book = getBook(x.bookId);
      return book ? [{ book, lines: lines(x) }] : [];
    });
  const sections = [
    {
      id: "both" as const,
      title: t("Books you've both read", "দুজনেরই পড়া বই"),
      list: items(data.both, (x) => [
        [t("You", "আপনি"), x.mine],
        [t("Them", "তিনি"), x.theirs],
      ]),
    },
    {
      id: "loved" as const,
      title: t("They loved, you haven't read", "তাঁর প্রিয়, আপনার পড়া হয়নি"),
      list: items(data.loved, (x) => (x.rating ? [[null, x.rating]] : [])),
    },
  ].filter((s) => s.list.length > 0);
  const sheet = sections.find((s) => s.id === open);

  return (
    <>
      {sections.map((s) => (
        <section key={s.id} aria-labelledby={`taste-${s.id}`} className="mt-8">
          <div className="mb-2 flex items-center justify-between gap-3">
            <h2 id={`taste-${s.id}`} className="font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
              {s.title} <span className="tabular-nums">· {num(s.list.length)}</span>
            </h2>
            <button
              type="button"
              onClick={() => setOpen(s.id)}
              aria-haspopup="dialog"
              className="-mr-2 inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full px-3 text-sm font-medium text-forest transition-colors hover:bg-forest-soft"
            >
              {t("All", "সব")} <ChevronRight size={14} aria-hidden />
            </button>
          </div>
          <Rail className="gap-3" label={s.title}>
            {s.list.slice(0, RAIL).map((x) => (
              <li key={x.book.id} className="w-20 shrink-0">
                <Tile x={x} />
              </li>
            ))}
          </Rail>
        </section>
      ))}
      <Sheet open={!!sheet} onClose={() => setOpen(null)} title={sheet?.title ?? ""}>
        <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4">
          {sheet?.list.map((x) => (
            <li key={x.book.id}>
              <Tile x={x} />
              <p className="mt-0.5 line-clamp-1 font-serif text-sm">{x.book.title}</p>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
