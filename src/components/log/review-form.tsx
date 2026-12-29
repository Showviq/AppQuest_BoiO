"use client";

// My review of a book: stars, words, or both (docs/14-reading-model.md). One review per book, so the form
// opens on the one I have. What is typed is kept on this device until it is saved. Also the book picker.

import { capsOf } from "@/lib/book-types";
import { By } from "@/components/names";
import { ChevronRight, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useBookSearch } from "@/components/book-search";
import { RequestBookLink } from "@/components/catalog/book-request";
import { useNum, useT } from "@/components/i18n";
import { useReading } from "@/components/library/use-reading";
import { isRead, useLibrary } from "@/components/library-store";
import { ReadingMark } from "@/components/log/reading-mark";
import { Sheet } from "@/components/sheet";
import { StarInput } from "@/components/stars";
import { Button, Counter, Switch, field, searchField, textareaField } from "@/components/ui";
import { VideoField, useVideoLink } from "@/components/video/video-field";
import { dayKey } from "@/lib/dates";
import { type EditionChoice, editionLabel } from "@/lib/editions";
import { REVIEW_MAX } from "@/lib/limits";
import { contentsOf } from "@/lib/collection-contents";
import { type Book, getBook, rememberBook } from "@/lib/mock-data";
import { finish, isFinish, myReview } from "@/lib/reading";

const DRAFT = "boio-review-draft:";
const readDraft = (id: string) => {
  try {
    return localStorage.getItem(DRAFT + id);
  } catch {
    return null;
  }
};
const keepDraft = (id: string, text: string | null) => {
  try {
    if (text === null) localStorage.removeItem(DRAFT + id);
    else localStorage.setItem(DRAFT + id, text);
  } catch {}
};
/** The reader threw away what they typed. */
export const dropReviewDraft = (bookId: string) => keepDraft(bookId, null);

type Editions = { editions?: EditionChoice[]; edition?: string };

export function ReviewSheet({ open, onClose, bookId, ...rest }: { open: boolean; onClose: () => void; bookId?: string } & Editions) {
  const t = useT();
  const { logs } = useLibrary();
  // Fresh form each time the sheet opens (state adjusted during render, no effect).
  const [wasOpen, setWasOpen] = useState(open);
  const [session, setSession] = useState(0);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession((n) => n + 1);
  }
  const mine = bookId && myReview(logs.filter((l) => l.bookId === bookId));
  return (
    <Sheet open={open} onClose={onClose} title={mine ? t("Edit review", "রিভিউ বদলান") : t("Review", "রিভিউ")}>
      <ReviewForm key={session} initialBookId={bookId} onDone={onClose} {...rest} />
    </Sheet>
  );
}

export function ReviewForm({
  initialBookId,
  onBook,
  onDone,
  editions,
  edition,
}: {
  initialBookId?: string;
  /** Told which book is chosen (the + sheet). */
  onBook?: (id?: string) => void;
  onDone: () => void;
} & Editions) {
  const [book, setBook] = useState<Book | undefined>(initialBookId ? getBook(initialBookId) : undefined);
  const chosen = book?.id;
  useEffect(() => onBook?.(chosen), [chosen, onBook]);
  if (!book) return <BookPicker onPick={setBook} can="review" />;
  const own = book.id === initialBookId;
  return <Details key={book.id} book={book} onChange={own ? undefined : () => setBook(undefined)} onDone={onDone} editions={own ? editions : undefined} edition={edition} />;
}

/** Pick a book: my Reading / Want list first, or search the catalog (useBookSearch). */
export function BookPicker({ onPick: pick, only, can }: { onPick: (b: Book) => void; only?: "reading"; /** What the book is picked for: a type that has none can't be chosen. */ can?: "review" | "highlight" }) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
  const [q, setQ] = useState("");
  const search = useBookSearch(q);
  const onPick = (b: Book) => {
    rememberBook(b);
    pick(b);
  };
  const results = q.trim()
    ? search.books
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
              disabled={!!can && !capsOf(b.type)[can]}
              onClick={() => onPick(b)}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors enabled:hover:bg-surface-2 disabled:opacity-60"
            >
              <BookCover book={b} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{b.title}</span>
                <span className="block truncate text-sm text-ink-soft">
                  {can && !capsOf(b.type)[can] ? (
                    can === "review" ? t("Not reviewed here", "এ ধরনের বইয়ের রিভিউ হয় না") : t("No highlights for this kind of book", "এ ধরনের বইয়ের হাইলাইট হয় না")
                  ) : (
                    <>
                      <By b={b} />
                      {b.year ? <> · {num(b.year)}</> : null}
                    </>
                  )}
                </span>
              </span>
              <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && results.length === 0 && !search.busy && (
        <div className="flex flex-col items-center py-4 text-sm text-ink-soft">
          {t("No books found", "কোনো বই পাওয়া যায়নি")}
          <RequestBookLink title={q} />
        </div>
      )}
    </div>
  );
}

function Details({ book, onChange, onDone, editions = [], edition }: { book: Book; onChange?: () => void; onDone: () => void } & Editions) {
  const t = useT();
  const num = useNum();
  const { library, logs, act } = useLibrary();
  const reading = useReading();
  const entry = library[book.id];
  const mine = logs.filter((l) => l.bookId === book.id);
  const old = myReview(mine);

  const [rating, setRating] = useState(entry?.rating ?? 0);
  const [text, setText] = useState(() => readDraft(book.id) ?? old?.review ?? "");
  const [spoiler, setSpoiler] = useState(Boolean(old?.spoiler));
  // The day it was finished: asked once, for a book read before Boi-O knew.
  const under = entry?.shelf === "reading" || entry?.shelf === "dnf";
  const askDate = !under && !mine.some((l) => isFinish(l) && l.date);
  const [date, setDate] = useState("");
  // Edition you read (optional, D-034): what the review says, else the reader's copy, else the one on screen.
  const [editionId, setEditionId] = useState(() => (editions.length > 1 ? (old?.editionId ?? entry?.editionId ?? edition ?? "") : (old?.editionId ?? "")));
  const [editionRating, setEditionRating] = useState(old?.editionRating ?? 0);
  // A collection (তিন গোয়েন্দা ভলিউম ১): offer to mark the books inside as read too. Only their
  // status changes; the rating and review stay on the collection.
  const [inside] = useState(() => (under || isRead(entry) ? [] : contentsOf(book.id).filter((b) => !isRead(library[b.id]))));
  const [markInside, setMarkInside] = useState(true);
  const words = text.trim();
  const video = useVideoLink(old?.videoId);
  const nothing = !words && !rating && !date && !old && !entry?.rating;

  const save = () => {
    reading.review(book.id, {
      text: words,
      rating,
      spoiler,
      videoId: video.id,
      editionId: editionId || undefined,
      editionRating: editionId && editionRating ? editionRating : undefined,
      date: date || undefined,
      copy: editionId ? { editionId, pages: editions.find((e) => e.id === editionId)?.pages ?? undefined } : undefined,
    });
    keepDraft(book.id, null);
    if (markInside)
      for (const b of inside) {
        rememberBook(b);
        act(b.id, (s, c) => finish(s, c, ""), b.pages);
      }
    onDone();
  };

  return (
    <div>
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
        <BookCover book={book} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight">{book.title}</p>
          <p className="truncate text-sm text-ink-soft">
            <By b={book} />
            {book.year ? <> · {num(book.year)}</> : null}
          </p>
          {under && <ReadingMark log={{ state: entry?.shelf === "dnf" ? "stopped" : "reading", stoppedPage: entry?.page }} className="mt-1" />}
        </div>
        {onChange && (
          <Button variant="ghost" size="sm" onClick={onChange}>
            {t("Change", "বদলান")}
          </Button>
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
            {t("In words", "নিজের ভাষায়")} <span className="font-normal text-ink-soft">· {t("optional", "ঐচ্ছিক")}</span>
          </span>
          {text.length > REVIEW_MAX * 0.8 && <Counter value={text} max={REVIEW_MAX} />}
        </span>
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            keepDraft(book.id, e.target.value === (old?.review ?? "") ? null : e.target.value);
          }}
          rows={4}
          maxLength={REVIEW_MAX}
          placeholder={t("What did you think?", "কেমন লাগল?")}
          className={`${textareaField} resize-y`}
        />
      </label>

      <div className="mt-2 divide-y divide-line">
        {words && <Switch label={t("Contains spoilers", "স্পয়লার আছে")} checked={spoiler} onChange={setSpoiler} />}
        {askDate && (
          <label className="flex min-h-14 items-center justify-between gap-3">
            <span>
              {t("Finished on", "শেষ করেছি")} <span className="text-sm text-ink-soft">· {t("optional", "ঐচ্ছিক")}</span>
            </span>
            <input type="date" value={date} max={dayKey()} onChange={(e) => setDate(e.target.value)} className={field.replace("w-full", "w-40")} />
          </label>
        )}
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

      <VideoField video={video} book={book} needsText={!words} />

      {editions.length > 1 && (
        <EditionTag t={t} editions={editions} value={editionId} onChange={setEditionId} rating={editionRating} onRating={setEditionRating} />
      )}

      <Button className="mt-4 w-full" onClick={save} disabled={nothing || video.bad || (Boolean(video.id) && !words)}>
        {t("Save", "সংরক্ষণ")}
      </Button>
    </div>
  );
}

/**
 * "Edition you read" (optional) and, once chosen, an optional 1–5 rating of how well that edition
 * is made: print, binding, editing (D-034). The star rating and review above stay with the book.
 */
function EditionTag({
  t,
  editions,
  value,
  onChange,
  rating,
  onRating,
}: {
  t: (en: string, bn: string) => string;
  editions: EditionChoice[];
  value: string;
  onChange: (v: string) => void;
  rating: number;
  onRating: (n: number) => void;
}) {
  const num = useNum();
  const label = t("How well is this edition made?", "সংস্করণটির মান কেমন?");
  return (
    <details className="mt-4 rounded-2xl border border-line px-3 py-2">
      <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm font-medium">
        <span>
          {t("Edition you read", "যে সংস্করণ পড়েছেন")} <span className="font-normal text-ink-soft">· {t("optional", "ঐচ্ছিক")}</span>
        </span>
        <ChevronRight size={16} aria-hidden className="shrink-0 text-ink-soft" />
      </summary>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={t("Edition you read", "যে সংস্করণ পড়েছেন")}
        className={`${field} mt-2`}
      >
        <option value="">{t("Don't say", "উল্লেখ নেই")}</option>
        {editions.map((e) => (
          <option key={e.id} value={e.id}>
            {editionLabel(e, t, num)}
          </option>
        ))}
      </select>
      {value && (
        <div className="mt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm">{label}</span>
            <div role="radiogroup" aria-label={label} className="flex gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  onClick={() => onRating(rating === n ? 0 : n)}
                  className={`size-8 rounded-full text-xs tabular-nums ${rating === n ? "bg-forest text-on-forest" : "bg-surface-2 text-ink-soft hover:bg-line"}`}
                >
                  {num(n)}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            {t("Print, binding, editing. Shared with the publisher only as totals.", "ছাপা, বাঁধাই, সম্পাদনা। প্রকাশক শুধু মোট সংখ্যা দেখবেন।")}
          </p>
        </div>
      )}
    </details>
  );
}
