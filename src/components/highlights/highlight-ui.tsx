"use client";

// Highlights (D-027): a short passage with page, optional note, spoiler switch and Public /
// Private, drawn as a book page. Each highlight has its own page (/highlights/[id]). The form is
// used by the + sheet, the book page, /highlights and editing.

import { Check, Ellipsis, EyeOff, Globe, Highlighter, ImageDown, Lock, Pencil, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import {
  type Highlight,
  type HighlightVisibility,
  isPublic,
  useHighlights,
  useVisibleHighlights,
} from "@/components/highlights/highlights-store";
import { ScanPage } from "@/components/highlights/scan-page";
import { useNum, useT } from "@/components/i18n";
import { BookPicker } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, Counter, Field, Switch, cn, field, searchField, textareaField } from "@/components/ui";
import { HIGHLIGHT_MAX_CHARS, HIGHLIGHT_MAX_WORDS, HIGHLIGHT_NOTE_MAX, fits, highlightTextOk } from "@/lib/limits";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";
import { getPerson } from "@/lib/mock/people";

/** A highlight's own page. */
export const highlightHref = (h: Pick<Highlight, "id">) => `/highlights/${encodeURIComponent(h.id)}`;
/** Link to the quote-card generator for a highlight. */
export const cardHref = (h: Pick<Highlight, "id">) => `/highlights/card?h=${encodeURIComponent(h.id)}`;

/** Small lock shown on my private highlights (only I ever see them). */
export function PrivateBadge() {
  const t = useT();
  return (
    <Badge>
      <Lock size={11} aria-hidden /> {t("Private", "প্রাইভেট")}
    </Badge>
  );
}

/** A highlight as a book page: Tiro Bangla text, page number, paper. The passage opens its page. */
export function HighlightCard({
  h,
  showBook = true,
  showWho = true,
  compact = false,
  link = true,
  actions = true,
}: {
  h: Highlight;
  showBook?: boolean;
  showWho?: boolean;
  compact?: boolean;
  /** false on the highlight's own page. */
  link?: boolean;
  /** Share and owner-menu icons (off on the highlight's own page, which has buttons). */
  actions?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const [reveal, setReveal] = useState(false);
  const book = getBook(h.bookId);
  const mine = h.handle === "me";
  const who = mine ? t("You", "আপনি") : getPerson(h.handle)?.name ?? h.handle;
  const hidden = h.spoiler && !reveal;
  const quote = <blockquote className={cn("font-serif leading-[2rem] text-ink", compact ? "line-clamp-4 text-base" : "text-lg")}>{h.text}</blockquote>;

  return (
    <figure className={cn("page-paper px-5 pb-3 pt-5", compact && "px-4 pt-4")}>
      {((showWho && !mine) || (mine && h.visibility === "private")) && (
        <figcaption className="mb-2 flex items-center gap-2 text-xs text-ink-soft">
          {showWho && !mine && (
            <>
              <Link href={`/u/${h.handle}`} className="flex items-center gap-1.5 font-medium text-ink hover:underline">
                <Avatar name={who} size="sm" /> {who}
              </Link>
              {t("highlighted", "হাইলাইট করেছেন")}
            </>
          )}
          {mine && h.visibility === "private" && <PrivateBadge />}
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
      ) : link ? (
        <Link href={highlightHref(h)} className="block rounded-md hover:opacity-90" aria-label={t("Open highlight", "হাইলাইট খুলুন")}>
          {quote}
        </Link>
      ) : (
        quote
      )}
      {h.note && !hidden && <p className="mt-2 border-l-2 border-gold/60 pl-3 text-sm text-ink-soft">{h.note}</p>}
      <div className="mt-3 flex items-center gap-2 text-xs text-ink-soft">
        {showBook && book && (
          <Link href={bookHref(h.bookId)} className="min-w-0 truncate font-serif text-sm text-forest hover:underline">
            {book.title}
          </Link>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1">
          {!compact && actions && (
            <Link
              href={cardHref(h)}
              aria-label={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              title={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
            >
              <ImageDown size={16} aria-hidden />
            </Link>
          )}
          {mine && !compact && actions && <HighlightMenu h={h} />}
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

/** Owner's overflow menu: Edit, Public / Private, Delete. */
export function HighlightMenu({ h, onDeleted }: { h: Highlight; onDeleted?: () => void }) {
  const t = useT();
  const toast = useToast();
  const { remove, setVisibility } = useHighlights();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  const close = () => {
    setOpen(false);
    setConfirm(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("Highlight options", "হাইলাইটের অপশন")}
        title={t("Options", "অপশন")}
        className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
      >
        <Ellipsis size={16} aria-hidden />
      </button>
      <Sheet open={open} onClose={close} title={t("Highlight", "হাইলাইট")}>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            className={item}
            onClick={() => {
              close();
              setEditing(true);
            }}
          >
            <Pencil size={18} aria-hidden /> {t("Edit", "সম্পাদনা")}
          </button>
          <p className="mt-2 px-3 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("Who can see it", "কারা দেখতে পাবেন")}</p>
          {(["public", "private"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={h.visibility === v}
              className={item}
              onClick={() => {
                if (h.visibility !== v) {
                  setVisibility(h.id, v);
                  toast(v === "public" ? t("Highlight is public", "হাইলাইট এখন পাবলিক") : t("Highlight is private", "হাইলাইট এখন প্রাইভেট"), "success");
                }
                close();
              }}
            >
              <VisibilityIcon v={v} />
              <span className="flex-1">
                <span className="block">{visibilityLabel(v, t)}</span>
                <span className="block text-xs text-ink-soft">{visibilityHint(v, t)}</span>
              </span>
              {h.visibility === v && <Check size={18} className="text-forest" aria-hidden />}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          {confirm ? (
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 text-sm">{t("Delete this highlight?", "হাইলাইটটি মুছবেন?")}</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                {t("Cancel", "বাতিল")}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  close();
                  remove(h.id);
                  toast(t("Highlight deleted", "হাইলাইট মুছে ফেলা হয়েছে"));
                  onDeleted?.();
                }}
              >
                {t("Delete", "মুছুন")}
              </Button>
            </div>
          ) : (
            <button type="button" className={cn(item, "text-danger")} onClick={() => setConfirm(true)}>
              <Trash2 size={18} aria-hidden /> {t("Delete", "মুছুন")}
            </button>
          )}
        </div>
      </Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title={t("Edit highlight", "হাইলাইট সম্পাদনা")}>
        {editing && <HighlightForm editing={h} onDone={() => setEditing(false)} />}
      </Sheet>
    </>
  );
}

const visibilityLabel = (v: HighlightVisibility, t: (en: string, bn: string) => string) => (v === "public" ? t("Public", "পাবলিক") : t("Private", "প্রাইভেট"));
const visibilityHint = (v: HighlightVisibility, t: (en: string, bn: string) => string) =>
  v === "public"
    ? t("On your profile, the book page and Browse", "আপনার প্রোফাইল, বইয়ের পাতা ও ব্রাউজে")
    : t("Only you can see it", "শুধু আপনি দেখতে পাবেন");
function VisibilityIcon({ v }: { v: HighlightVisibility }) {
  return v === "public" ? <Globe size={18} aria-hidden /> : <Lock size={18} aria-hidden />;
}

/** Public / Private segmented toggle. */
export function VisibilityToggle({ value, onChange }: { value: HighlightVisibility; onChange: (v: HighlightVisibility) => void }) {
  const t = useT();
  return (
    <div>
      <div role="radiogroup" aria-label={t("Who can see it", "কারা দেখতে পাবেন")} className="inline-flex rounded-full border border-line bg-surface p-1">
        {(["public", "private"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm transition-colors",
              value === v ? "bg-forest font-medium text-on-forest" : "text-ink-soft hover:text-ink",
            )}
          >
            {v === "public" ? <Globe size={15} aria-hidden /> : <Lock size={15} aria-hidden />} {visibilityLabel(v, t)}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-soft">{visibilityHint(value, t)}</p>
    </div>
  );
}

/** Book page section: public highlights of this book (mine included), newest first. */
export function BookHighlights({ bookId }: { bookId: string }) {
  const t = useT();
  const num = useNum();
  const { mine, others } = useVisibleHighlights();
  const [open, setOpen] = useState(false);
  const list = [...mine, ...others].filter((h) => h.bookId === bookId && isPublic(h)).sort((a, b) => b.created - a.created);
  const myCount = mine.filter((h) => h.bookId === bookId).length;
  return (
    <section aria-labelledby="w-hl" className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="w-hl" className="font-display text-xl font-extrabold tracking-tight">
          {t("Highlights", "হাইলাইট")} {list.length > 0 && <span className="text-sm font-medium text-ink-soft">{num(list.length)}</span>}
        </h2>
        <div className="flex items-center gap-2">
          {list.length > 0 && (
            <Link href={`/highlights/browse?book=${encodeURIComponent(bookId)}`} className="text-sm font-medium text-forest hover:underline">
              {t("See all", "সব দেখুন")}
            </Link>
          )}
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
            <Highlighter size={15} aria-hidden /> {t("Add", "যোগ")}
          </Button>
        </div>
      </div>
      {list.length === 0 ? (
        <p className="text-sm text-ink-soft">{t("No highlights yet", "এখনো কোনো হাইলাইট নেই")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.slice(0, 3).map((h) => (
            <li key={h.id}>
              <HighlightCard h={h} showBook={false} />
            </li>
          ))}
        </ul>
      )}
      {myCount > 0 && (
        <Link href={`/highlights?book=${encodeURIComponent(bookId)}`} className="mt-3 inline-flex items-center gap-1.5 text-sm font-medium text-forest hover:underline">
          <Highlighter size={14} aria-hidden /> {t(`Your highlights · ${myCount}`, `আপনার হাইলাইট · ${num(myCount)}`)}
        </Link>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New highlight", "নতুন হাইলাইট")}>
        {open && <HighlightForm initialBookId={bookId} onDone={() => setOpen(false)} />}
      </Sheet>
    </section>
  );
}

/** Searchable list of books with a count each; used to filter highlights by book. */
export function HighlightBookPicker({
  open,
  onClose,
  counts,
  onPick,
  title,
}: {
  open: boolean;
  onClose: () => void;
  counts: Map<string, number>;
  onPick: (bookId: string) => void;
  title: string;
}) {
  const t = useT();
  const num = useNum();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const rows = [...counts]
    .map(([id, n]) => ({ book: getBook(id), n }))
    .filter((r): r is { book: Book; n: number } => Boolean(r.book))
    .filter((r) => !needle || r.book.title.toLowerCase().includes(needle) || r.book.author.toLowerCase().includes(needle))
    .sort((a, b) => b.n - a.n || a.book.title.localeCompare(b.book.title));
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <label className="relative block">
        <span className="sr-only">{t("Search books", "বই খুঁজুন")}</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Title or author", "বই বা লেখক")} className={searchField} autoComplete="off" />
      </label>
      <ul className="mt-3 flex flex-col">
        {rows.map(({ book, n }) => (
          <li key={book.id}>
            <button
              type="button"
              onClick={() => {
                onPick(book.id);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2"
            >
              <span className="w-9 shrink-0">
                <BookCover book={book} size="sm" fill />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{book.title}</span>
                <span className="block truncate text-xs text-ink-soft">{book.author}</span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-ink-soft">{num(n)}</span>
            </button>
          </li>
        ))}
        {rows.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-soft">{t("No books found", "কোনো বই পাওয়া যায়নি")}</li>}
      </ul>
    </Sheet>
  );
}

/** New highlight (pick a book unless given) or edit one: page, passage (typed or scanned), note, spoiler, visibility. */
export function HighlightForm({ initialBookId, editing, onDone }: { initialBookId?: string; editing?: Highlight; onDone: () => void }) {
  const start = editing?.bookId ?? initialBookId;
  const [book, setBook] = useState<Book | undefined>(start ? getBook(start) : undefined);
  if (!book) return <BookPicker onPick={setBook} />;
  return <HighlightDetails book={book} editing={editing} onChange={start ? undefined : () => setBook(undefined)} onDone={onDone} />;
}

function HighlightDetails({ book, editing, onChange, onDone }: { book: Book; editing?: Highlight; onChange?: () => void; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { add, update, lastVisibility } = useHighlights();
  const [page, setPage] = useState(editing?.page ? String(editing.page) : "");
  const [text, setText] = useState(editing?.text ?? "");
  const [note, setNote] = useState(editing?.note ?? "");
  const [spoiler, setSpoiler] = useState(editing?.spoiler ?? false);
  const [visibility, setVisibility] = useState<HighlightVisibility>(editing?.visibility ?? lastVisibility);
  const [scanned, setScanned] = useState(editing?.source === "scan");
  const [error, setError] = useState<[string, string] | null>(null);
  const ok = highlightTextOk(text) && fits(note, HIGHLIGHT_NOTE_MAX);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const data = {
          bookId: book.id,
          page: page ? Number(page) : undefined,
          text,
          note: note || undefined,
          spoiler,
          source: scanned ? ("scan" as const) : ("typed" as const),
          visibility,
        };
        const r = editing ? update(editing.id, data) : add(data);
        if (Array.isArray(r)) {
          setError(r);
          return;
        }
        toast(editing ? t("Highlight updated", "হাইলাইট হালনাগাদ হয়েছে") : t("Highlight saved", "হাইলাইট সংরক্ষিত"), "success");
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

      <VisibilityToggle value={visibility} onChange={setVisibility} />

      {error && (
        <p role="alert" className="text-sm text-danger">
          {t(...error)}
        </p>
      )}
      <Button type="submit" className="w-full" disabled={!ok}>
        {editing ? t("Save changes", "পরিবর্তন সংরক্ষণ") : t("Save highlight", "হাইলাইট সংরক্ষণ")}
      </Button>
    </form>
  );
}
