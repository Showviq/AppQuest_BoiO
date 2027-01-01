"use client";

import { ArrowRight, Check, Highlighter, Library, PackageCheck, PenLine, Share2 } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ShelvesSheet, StatusSheet } from "@/components/book-actions";
import { HighlightForm } from "@/components/highlights/highlight-form";
import { useNum, useT } from "@/components/i18n";
import { isOwned, useLibrary } from "@/components/library-store";
import { useShelves } from "@/components/library/shelves-store";
import { useReading } from "@/components/library/use-reading";
import { ReviewSheet } from "@/components/log/review-form";
import { By, Title, useNames } from "@/components/names";
import { useShareLink } from "@/components/share-link";
import { Sheet } from "@/components/sheet";
import { StarInput } from "@/components/stars";
import { useToast } from "@/components/toast";
import { cn } from "@/components/ui";
import { capsOf } from "@/lib/book-types";
import { copyPages } from "@/lib/editions";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";
import { myReview } from "@/lib/reading";
import { type MenuPart, knowBook, useStatuses } from "./cover-menu";

type Open = MenuPart | "review" | "highlight" | null;

/** Everything a cover offers, for one book. Which actions show follows the book's type (lib/book-types.ts). */
export function CoverMenuSheet({ book: given, part }: { book: Book; part: MenuPart }) {
  const t = useT();
  const num = useNum();
  const names = useNames();
  const toast = useToast();
  const share = useShareLink();
  const { library, logs, set } = useLibrary();
  const go = useReading();
  const shelves = useShelves();
  const [open, setOpen] = useState<Open>(part);
  const [known, setKnown] = useState(false);
  useEffect(() => {
    void knowBook(given).then(() => setKnown(true));
  }, [given]);

  // What the cover's list knew, until the device has the whole book.
  const book = (known && getBook(given.id)) || given;
  const caps = capsOf(book.type);
  const statuses = useStatuses(book, () => setOpen("status"));
  const entry = library[book.id];
  const owned = isOwned(entry);
  const reviewed = Boolean(myReview(logs.filter((l) => l.bookId === book.id)));
  const inShelves = shelves.shelves.filter((s) => s.bookIds.includes(book.id)).length;
  const close = () => setOpen(null);

  const square = (on: boolean) =>
    cn(
      "flex min-h-20 min-w-0 flex-1 flex-col items-center justify-center gap-1.5 rounded-xl px-1 text-center text-xs font-medium leading-tight transition-colors",
      on ? "bg-forest-soft text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    );
  const line = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-surface-2";

  return (
    <>
      <Sheet open={open === "menu"} onClose={close} title={t("Quick actions", "দ্রুত কাজ")}>
        <div className="flex items-center gap-3">
          <Link href={bookHref(book.slug ?? book.id)} onClick={close} className="w-14 shrink-0 rounded-md" tabIndex={-1} aria-hidden>
            <BookCover book={book} size="sm" fill />
          </Link>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 font-serif text-lg leading-snug"><Title b={book} /></p>
            <p className="truncate text-sm text-ink-soft"><By b={book} /></p>
          </div>
        </div>

        <div className="mt-4 flex gap-1">
          {caps.log &&
            statuses.map(({ id, on, label, icon: Icon, tap }) => (
              <button key={id} type="button" aria-pressed={on} onClick={tap} className={square(on)}>
                <Icon size={24} aria-hidden /> {label}
              </button>
            ))}
          <button type="button" aria-haspopup="dialog" onClick={() => setOpen("shelves")} className={square(inShelves > 0)}>
            <Library size={24} aria-hidden />
            <span>
              {t("Shelves", "শেলফ")}
              {inShelves > 0 && <span className="tabular-nums"> · {num(inShelves)}</span>}
            </span>
          </button>
        </div>

        {caps.rate && (
          <div className="mt-3 flex flex-col items-center gap-1 border-t border-line pt-3">
            <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">{entry?.rating ? t("Your stars", "আপনার রেটিং") : t("Rate", "রেটিং দিন")}</span>
            <StarInput value={entry?.rating ?? 0} onChange={(v) => void knowBook(book).then(() => go.rate(book.id, v === entry?.rating ? 0 : v))} />
          </div>
        )}

        <div className="mt-3 border-t border-line pt-2">
          {caps.review && (
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen("review")} className={line}>
              <PenLine size={18} aria-hidden /> {reviewed ? t("Edit review", "রিভিউ বদলান") : t("Write a review", "রিভিউ লিখুন")}
            </button>
          )}
          {caps.highlight && (
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen("highlight")} className={line}>
              <Highlighter size={18} aria-hidden /> {t("Add a highlight", "হাইলাইট যোগ করুন")}
            </button>
          )}
          {book.type !== "scripture" && (
            <button
              type="button"
              role="switch"
              aria-checked={owned}
              onClick={() =>
                void knowBook(book).then(() => {
                  set(book.id, { owned: !owned });
                  toast(owned ? t("Removed from Owned", "নিজের কপি থেকে সরানো হয়েছে") : t("Added to Owned", "নিজের কপিতে যোগ হয়েছে"), owned ? "info" : "success");
                })
              }
              className={line}
            >
              <PackageCheck size={18} aria-hidden /> <span className="flex-1">{t("I own a copy", "আমার কপি আছে")}</span>
              {owned && <Check size={18} className="text-forest" aria-hidden />}
            </button>
          )}
          <button type="button" onClick={() => void share(bookHref(book.slug ?? book.id), names.title(book))} className={line}>
            <Share2 size={18} aria-hidden /> {t("Share", "শেয়ার")}
          </button>
          <Link href={bookHref(book.slug ?? book.id)} onClick={close} className={line}>
            <ArrowRight size={18} aria-hidden /> {t("Open the book", "বইটি দেখুন")}
          </Link>
        </div>
      </Sheet>

      <StatusSheet book={book} caps={caps} open={open === "status"} onClose={close} total={copyPages(entry, book)} />
      <ShelvesSheet book={book} api={shelves} open={open === "shelves"} onClose={close} />
      {caps.review && known && <ReviewSheet open={open === "review"} onClose={close} bookId={book.id} />}
      <Sheet open={open === "highlight"} onClose={close} title={t("New highlight", "নতুন হাইলাইট")}>
        {open === "highlight" && known && <HighlightForm initialBookId={book.id} onDone={close} />}
      </Sheet>
    </>
  );
}
