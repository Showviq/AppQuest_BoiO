"use client";

// Highlights (D-027): a short passage with page, optional note and spoiler switch, drawn as a
// book page. The form is used by the + sheet, the book page and /highlights.

import { EyeOff, Highlighter, ImageDown, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { type Highlight, useHighlights } from "@/components/highlights/highlights-store";
import { ScanPage } from "@/components/highlights/scan-page";
import { useNum, useT } from "@/components/i18n";
import { BookPicker } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Avatar, Button, Counter, Field, Switch, cn, field, textareaField } from "@/components/ui";
import { HIGHLIGHT_MAX_CHARS, HIGHLIGHT_MAX_WORDS, HIGHLIGHT_NOTE_MAX, fits, highlightTextOk } from "@/lib/limits";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";
import { highlightsByOthers } from "@/lib/mock/highlights";
import { getPerson } from "@/lib/mock/people";

/** Link to the quote-card generator for a highlight. */
export const cardHref = (h: Pick<Highlight, "id" | "handle" | "bookId" | "text">) =>
  h.handle === "me"
    ? `/highlights/card?h=${encodeURIComponent(h.id)}`
    : `/highlights/card?book=${encodeURIComponent(h.bookId)}&text=${encodeURIComponent(h.text)}`;

/** A highlight as a book page: Tiro Bangla text, page number, paper. */
export function HighlightCard({
  h,
  showBook = true,
  showWho = true,
  compact = false,
}: {
  h: Highlight;
  showBook?: boolean;
  showWho?: boolean;
  compact?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { remove } = useHighlights();
  const [reveal, setReveal] = useState(false);
  const book = getBook(h.bookId);
  const mine = h.handle === "me";
  const who = mine ? t("You", "আপনি") : getPerson(h.handle)?.name ?? h.handle;
  const hidden = h.spoiler && !reveal;

  return (
    <figure className={cn("page-paper px-5 pb-3 pt-5", compact && "px-4 pt-4")}>
      {showWho && !mine && (
        <figcaption className="mb-2 flex items-center gap-2 text-xs text-ink-soft">
          <Link href={`/u/${h.handle}`} className="flex items-center gap-1.5 font-medium text-ink hover:underline">
            <Avatar name={who} size="sm" /> {who}
          </Link>
          {t("highlighted", "হাইলাইট করেছেন")}
        </figcaption>
      )}
      {hidden ? (
        <button
          type="button"
          onClick={() => setReveal(true)}
          className="flex min-h-16 w-full items-center justify-center gap-2 rounded-lg bg-surface-2/70 text-sm font-medium text-ink-soft hover:text-ink"
        >
          <EyeOff size={16} aria-hidden /> {t("Spoiler · tap to show", "স্পয়লার · দেখতে চাপুন")}
        </button>
      ) : (
        <blockquote className={cn("font-serif leading-[2rem] text-ink", compact ? "line-clamp-4 text-base" : "text-lg")}>{h.text}</blockquote>
      )}
      {h.note && !hidden && <p className="mt-2 border-l-2 border-gold/60 pl-3 text-sm text-ink-soft">{h.note}</p>}
      <div className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
        {showBook && book && (
          <Link href={bookHref(h.bookId)} className="min-w-0 truncate font-serif text-sm text-forest hover:underline">
            {book.title}
          </Link>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {!compact && (
            <Link
              href={cardHref(h)}
              aria-label={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              title={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
            >
              <ImageDown size={16} aria-hidden />
            </Link>
          )}
          {mine && !compact && (
            <button
              type="button"
              aria-label={t("Delete highlight", "হাইলাইট মুছুন")}
              title={t("Delete", "মুছুন")}
              onClick={() => {
                remove(h.id);
                toast(t("Highlight deleted", "হাইলাইট মুছে ফেলা হয়েছে"));
              }}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-danger"
            >
              <Trash2 size={16} aria-hidden />
            </button>
          )}
          {h.page ? (
            <span className="font-serif tabular-nums italic">
              {t("p.", "পৃ.")} {num(h.page)}
            </span>
          ) : null}
        </span>
      </div>
    </figure>
  );
}

/** Book page section: my highlights first, then other readers' (spoilers stay hidden). */
export function BookHighlights({ bookId }: { bookId: string }) {
  const t = useT();
  const num = useNum();
  const { highlights } = useHighlights();
  const [open, setOpen] = useState(false);
  const [all, setAll] = useState(false);
  const list = [...highlights.filter((h) => h.bookId === bookId), ...highlightsByOthers(bookId)];
  const shown = all ? list : list.slice(0, 3);
  return (
    <section aria-labelledby="w-hl" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="w-hl" className="font-display text-xl font-extrabold tracking-tight">
          {t("Highlights", "হাইলাইট")} {list.length > 0 && <span className="text-sm font-medium text-ink-soft">{num(list.length)}</span>}
        </h2>
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <Highlighter size={15} aria-hidden /> {t("Add", "যোগ")}
        </Button>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("No highlights yet", "এখনো কোনো হাইলাইট নেই")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((h) => (
            <li key={h.id}>
              <HighlightCard h={h} showBook={false} />
            </li>
          ))}
        </ul>
      )}
      {list.length > 3 && !all && (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(true)}>
          {t("Show all", "সব দেখুন")} · {num(list.length)}
        </Button>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New highlight", "নতুন হাইলাইট")}>
        {open && <HighlightForm initialBookId={bookId} onDone={() => setOpen(false)} />}
      </Sheet>
    </section>
  );
}

/** New highlight: pick a book (unless given), then page, passage (typed or scanned), note, spoiler. */
export function HighlightForm({ initialBookId, onDone }: { initialBookId?: string; onDone: () => void }) {
  const [book, setBook] = useState<Book | undefined>(initialBookId ? getBook(initialBookId) : undefined);
  if (!book) return <BookPicker onPick={setBook} />;
  return <HighlightDetails book={book} onChange={initialBookId ? undefined : () => setBook(undefined)} onDone={onDone} />;
}

function HighlightDetails({ book, onChange, onDone }: { book: Book; onChange?: () => void; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { add } = useHighlights();
  const [page, setPage] = useState("");
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [spoiler, setSpoiler] = useState(false);
  const [scanned, setScanned] = useState(false);
  const [error, setError] = useState<[string, string] | null>(null);
  const ok = highlightTextOk(text) && fits(note, HIGHLIGHT_NOTE_MAX);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const r = add({
          bookId: book.id,
          page: page ? Number(page) : undefined,
          text,
          note: note || undefined,
          spoiler,
          source: scanned ? "scan" : "typed",
        });
        if (Array.isArray(r)) {
          setError(r);
          return;
        }
        toast(t("Highlight saved", "হাইলাইট সংরক্ষিত"), "success");
        onDone();
      }}
    >
      <div className="flex items-center gap-3 rounded-2xl bg-surface-2 p-3">
        <BookCover book={book} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-serif text-lg leading-tight">{book.title}</p>
          <p className="truncate text-sm text-ink-soft">{book.author}</p>
        </div>
        {onChange && (
          <Button type="button" variant="ghost" size="sm" onClick={onChange}>
            {t("Change", "বদলান")}
          </Button>
        )}
      </div>

      <ScanPage
        onUse={(s) => {
          setText(s);
          setScanned(true);
        }}
      />

      <Field
        label={t("Passage", "অংশ")}
        aside={<Counter value={text} max={HIGHLIGHT_MAX_CHARS} maxWords={HIGHLIGHT_MAX_WORDS} />}
        hint={t("A short quote, not whole pages.", "ছোট উদ্ধৃতি, পুরো পৃষ্ঠা নয়।")}
      >
        {(a) => (
          <textarea
            {...a}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            rows={4}
            required
            className={`${textareaField} font-serif text-base`}
          />
        )}
      </Field>

      <div className="grid grid-cols-[7rem_1fr] items-end gap-3">
        <Field label={t("Page", "পৃষ্ঠা")}>
          {(a) => (
            <input
              {...a}
              type="number"
              inputMode="numeric"
              min={1}
              max={book.pages || undefined}
              value={page}
              onChange={(e) => setPage(e.target.value)}
              placeholder={book.pages ? `1–${num(book.pages)}` : ""}
              className={field}
            />
          )}
        </Field>
        <Switch label={t("Spoiler", "স্পয়লার")} checked={spoiler} onChange={setSpoiler} />
      </div>

      <Field label={t("Note", "নোট")} hint={t("Optional", "ঐচ্ছিক")} aside={<Counter value={note} max={HIGHLIGHT_NOTE_MAX} />}>
        {(a) => <textarea {...a} value={note} onChange={(e) => setNote(e.target.value)} maxLength={HIGHLIGHT_NOTE_MAX} rows={2} className={textareaField} />}
      </Field>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(...error)}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!ok}>
        {t("Save highlight", "হাইলাইট সংরক্ষণ")}
      </Button>
    </form>
  );
}
