"use client";

// Log / review a book (Letterboxd model, D-018). The only thing a reader
// publishes: a log (read it, optional date/rating) or a review (log + text).
// Saving writes to the social store AND marks the book Read in the library.

import { ChevronRight, Search } from "lucide-react";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { useSocial } from "@/components/social/social-store";
import { StarInput } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Button, Switch, field, searchField, textareaField, Counter } from "@/components/ui";
import { contentsOf } from "@/lib/collection-contents";
import { type Book, getBook, rememberBook, searchBooks } from "@/lib/mock-data";
import { REVIEW_MAX } from "@/lib/limits";
import { dayKey } from "@/lib/dates";

const today = () => dayKey(); // YYYY-MM-DD, Bangladesh time

export function LogSheet({ open, onClose, bookId }: { open: boolean; onClose: () => void; bookId?: string }) {
  const t = useT();
  // Fresh form each time the sheet opens (state adjusted during render, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  const [session, setSession] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((n) => n + 1);
  }

  return (
    <Sheet open={open} onClose={onClose} title={t("I read…", "পড়েছি…")}>
      <LogForm key={session} initialBookId={bookId} onDone={onClose} />
    </Sheet>
  );
}

export function LogForm({ initialBookId, onDone }: { initialBookId?: string; onDone: () => void }) {
  const t = useT();
  const [book, setBook] = useState<Book | undefined>(initialBookId ? getBook(initialBookId) : undefined);
  if (!book) return <BookPicker onPick={setBook} />;
  return <LogDetails book={book} onChange={initialBookId ? undefined : () => setBook(undefined)} onDone={onDone} t={t} />;
}

export function BookPicker({ onPick, only }: { onPick: (b: Book) => void; only?: "reading" }) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
  const [q, setQ] = useState("");
  const results = q.trim()
    ? searchBooks(q).slice(0, 8)
    : Object.entries(library)
        .filter(([, e]) => e.shelf === "reading" || (only !== "reading" && e.shelf === "want"))
        .sort(([, a], [, b]) => b.updated - a.updated)
        .map(([id]) => getBook(id))
        .filter((b): b is Book => Boolean(b))
        .slice(0, 6);

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{t("Search books", "বই খুঁজুন")}</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Title or author", "বই বা লেখক")}
          className={searchField}
          autoComplete="off"
        />
      </label>
      {!q.trim() && results.length > 0 && (
        <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("From your library", "আপনার লাইব্রেরি থেকে")}</p>
      )}
      <ul className="mt-2 flex flex-col" aria-live="polite">
        {results.map((b) => (
          <li key={b.id}>
            <button
              type="button"
              onClick={() => onPick(b)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-surface-2"
            >
              <BookCover book={b} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{b.title}</span>
                <span className="block truncate text-sm text-ink-soft">
                  {b.author}
                  {b.year ? <> · {num(b.year)}</> : null}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && results.length === 0 && (
        <p className="py-6 text-center text-sm text-ink-soft">{t("No books found", "কোনো বই পাওয়া যায়নি")}</p>
      )}
    </div>
  );
}

function LogDetails({
  book,
  onChange,
  onDone,
  t,
}: {
  book: Book;
  onChange?: () => void;
  onDone: () => void;
  t: (en: string, bn: string) => string;
}) {
  const num = useNum();
  const { library, set } = useLibrary();
  const { addLog, logs } = useSocial();
  const toast = useToast();
  const entry = library[book.id];

  const [dated, setDated] = useState(true);
  const [date, setDate] = useState(today);
  // "Read before" only if I already logged it; the status alone may have just been set by finishing it.
  const [reread, setReread] = useState(() => logs.some((l) => l.bookId === book.id));
  const [rating, setRating] = useState(entry?.rating ?? 0);
  const [review, setReview] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  // A collection (তিন গোয়েন্দা ভলিউম ১): offer to mark the books inside as read too. Only their
  // status changes; the rating and review stay on the collection.
  const [inside] = useState(() => contentsOf(book.id).filter((b) => library[b.id]?.shelf !== "read"));
  const [markInside, setMarkInside] = useState(true);
  const text = review.trim();

  const save = () => {
    addLog({
      bookId: book.id,
      rating: rating || undefined,
      review: text || undefined,
      spoiler: text && spoiler ? true : undefined,
      reread: reread || undefined,
      date: dated ? date : "",
    });
    set(book.id, {
      shelf: "read",
      page: book.pages,
      ...(rating ? { rating } : {}),
      ...(text ? { review: text } : {}),
    });
    if (markInside) {
      for (const b of inside) {
        rememberBook(b);
        set(b.id, { shelf: "read", ...(b.pages ? { page: b.pages } : {}) });
      }
    }
    toast(text ? t("Reviewed", "রিভিউ হয়েছে") : t("Logged", "লগ হয়েছে"), "success");
    onDone();
  };

  return (
    <div>
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
        <BookCover book={book} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight">{book.title}</p>
          <p className="truncate text-sm text-ink-soft">
            {book.author}
                  {book.year ? <> · {num(book.year)}</> : null}
          </p>
        </div>
        {onChange && (
          <Button variant="ghost" size="sm" onClick={onChange}>
            {t("Change", "বদলান")}
          </Button>
        )}
      </div>

      <div className="mt-2 divide-y divide-line">
        <div>
          <Switch label={t("Finished on", "শেষ করেছি")} checked={dated} onChange={setDated} />
          {dated && (
            <input
              type="date"
              value={date}
              max={today()}
              onChange={(e) => setDate(e.target.value || today())}
              aria-label={t("Finished on", "শেষ করেছি")}
              className={`${field} mb-3`}
            />
          )}
        </div>
        <Switch label={t("I've read this before", "আগেও পড়েছি")} checked={reread} onChange={setReread} />
        {inside.length > 0 && (
          <Switch
            label={t(
              `Also mark the ${inside.length === 1 ? "book" : `${num(inside.length)} books`} inside as read`,
              `ভেতরের ${num(inside.length)}টি বইও পড়া হিসেবে চিহ্নিত করুন`,
            )}
            checked={markInside}
            onChange={setMarkInside}
          />
        )}
      </div>

      <div className="mt-4 flex flex-col items-center">
        <StarInput value={rating} onChange={(v) => setRating((r) => (r === v ? 0 : v))} />
        <p className="mt-1 text-sm text-ink-soft" aria-live="polite">
          {rating ? `${num(rating)} / ${num(5)}` : t("Tap to rate · half stars allowed", "রেটিং দিন · অর্ধেক তারাও চলে")}
        </p>
      </div>

      <label className="mt-4 block">
        <span className="mb-1.5 flex items-baseline justify-between gap-3 text-sm font-medium">
          <span>
            {t("Review", "রিভিউ")} <span className="font-normal text-ink-soft">· {t("optional", "ঐচ্ছিক")}</span>
          </span>
          {review.length > REVIEW_MAX * 0.8 && <Counter value={review} max={REVIEW_MAX} />}
        </span>
        <textarea
          value={review}
          onChange={(e) => setReview(e.target.value)}
          rows={4}
          maxLength={REVIEW_MAX}
          placeholder={t("What did you think?", "কেমন লাগল?")}
          className={`${textareaField} resize-y`}
        />
      </label>

      <div inert={!text} className={text ? "" : "opacity-50"}>
        <Switch label={t("Contains spoilers", "স্পয়লার আছে")} checked={Boolean(text) && spoiler} onChange={setSpoiler} />
      </div>

      <Button className="mt-4 w-full" onClick={save}>
        {t("Save", "সংরক্ষণ")}
      </Button>
    </div>
  );
}
