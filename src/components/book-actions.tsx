"use client";

// Book-page actions (Letterboxd model, D-018): one-tap Reading, Read and
// Reading list (mutually exclusive statuses), Shelf (user collections),
// "I own a copy", rating (marks Read) and "Review or log".

import { BookCheck, BookOpen, BookX, BookmarkCheck, BookmarkPlus, Check, Library, Lock, PackageCheck, PenLine, Plus } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { inReadingList, isNotFinished, isOwned, isRead, isReading, useLibrary } from "@/components/library-store";
import { shelfColors, useShelves } from "@/components/library/shelves-store";
import { type EditionChoice, LogSheet } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { StarInput } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Button, Progress, Switch, cn, field } from "@/components/ui";
import type { Book } from "@/lib/mock-data";
import { BOOK_CAPS, type BookCaps } from "@/lib/book-types";
import { SHELF_NAME_MAX } from "@/lib/limits";

type ShelvesApi = ReturnType<typeof useShelves>;

/**
 * The actions card on the book page. Owns its sheets. `caps` (lib/book-types.ts) hides what the
 * book's type does not allow: a report or a magazine issue can only be shelved.
 */
export function BookActions({
  book,
  caps = BOOK_CAPS.book,
  editions,
  edition,
}: {
  book: Book;
  caps?: BookCaps;
  /** Catalog editions for the log sheet's optional "Edition you read" (D-034). */
  editions?: EditionChoice[];
  /** The edition on screen: the tag's preset when the reader has not tagged one. */
  edition?: string;
}) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, toggleRead, toggleReadingList, toggleReading, setOwned, rate, markNotFinished, resumeReading } = useLibrary();
  const shelvesApi = useShelves();
  const [sheet, setSheet] = useState<"shelves" | "log" | "progress" | null>(null);

  const entry = library[book.id];
  const read = isRead(entry);
  const listed = inReadingList(entry);
  const reading = isReading(entry);
  const dnf = isNotFinished(entry);
  const owned = isOwned(entry);
  const inShelves = shelvesApi.shelves.filter((s) => s.bookIds.includes(book.id)).length;
  const page = entry?.page ?? 0;
  const pct = book.pages ? Math.round((page / book.pages) * 100) : 0;

  const toggle = (on: boolean) =>
    cn(
      "flex min-h-20 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 text-center text-xs font-medium leading-tight transition-colors sm:text-sm",
      on ? "bg-forest-soft text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    );

  return (
    <section aria-label={t("Your actions", "আপনার কাজ")} className="stitch rounded-2xl border border-line bg-surface p-3 shadow-xs">
      <div className={caps.log ? "grid grid-cols-4 gap-1" : "grid grid-cols-1 gap-1"}>
        {caps.log && (
          <>
        <button
          type="button"
          aria-pressed={reading}
          className={toggle(reading)}
          onClick={() => {
            toggleReading(book.id);
            toast(reading ? t("Stopped reading", "পড়া থামানো হয়েছে") : t("Reading now", "এখন পড়ছেন"), reading ? "info" : "success");
          }}
        >
          <BookOpen size={24} aria-hidden />
          {t("Reading", "পড়ছি")}
        </button>
        <button
          type="button"
          aria-pressed={read}
          className={toggle(read)}
          onClick={() => {
            toggleRead(book.id, book.pages);
            toast(read ? t("Unmarked", "সরানো হয়েছে") : t("Marked read", "পড়া হয়েছে"), read ? "info" : "success");
          }}
        >
          <BookCheck size={24} aria-hidden />
          {t("Read", "পড়েছি")}
        </button>
        <button
          type="button"
          aria-pressed={listed}
          className={toggle(listed)}
          onClick={() => {
            toggleReadingList(book.id);
            toast(
              listed ? t("Removed from list", "তালিকা থেকে সরানো হয়েছে") : t("Added to list", "তালিকায় যোগ হয়েছে"),
              listed ? "info" : "success"
            );
          }}
        >
          {listed ? <BookmarkCheck size={24} aria-hidden /> : <BookmarkPlus size={24} aria-hidden />}
          {t("Reading list", "পড়ার তালিকা")}
        </button>
          </>
        )}
        <button type="button" aria-haspopup="dialog" className={toggle(inShelves > 0)} onClick={() => setSheet("shelves")}>
          <Library size={24} aria-hidden />
          <span>
            {t("Shelf", "শেলফ")}
            {inShelves > 0 && <span className="tabular-nums"> · {num(inShelves)}</span>}
          </span>
        </button>
      </div>

      {/* Progress needs a page count; some catalog books have none. */}
      {caps.log && reading && book.pages > 0 && (
        <div className="mt-2 rounded-xl bg-surface-2 p-3 motion-safe:animate-[rise-in_260ms_ease-out]">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="flex items-baseline justify-between gap-2 text-sm">
                <span>
                  {t("p.", "পৃ.")} <b className="tabular-nums">{num(page)}</b>{" "}
                  <span className="text-ink-soft">/ {num(book.pages)}</span>
                </span>
                <span className="tabular-nums text-ink-soft">{num(pct)}%</span>
              </p>
              <Progress value={pct} className="mt-1.5" />
            </div>
            <Button size="sm" onClick={() => setSheet("progress")} aria-haspopup="dialog">
              {t("Update", "আপডেট")}
            </Button>
          </div>
          <button
            type="button"
            onClick={() => {
              markNotFinished(book.id);
              toast(t("Moved to Not finished", "অসমাপ্ত-তে রাখা হলো"), "info", {
                label: t("Undo", "ফেরান"),
                onClick: () => resumeReading(book.id),
              });
            }}
            className="mt-2 inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-ink-soft hover:bg-surface hover:text-ink"
          >
            <BookX size={14} aria-hidden /> {t("Not finished", "অসমাপ্ত")}
          </button>
        </div>
      )}

      {caps.log && dnf && (
        <div className="mt-2 flex items-center gap-3 rounded-xl bg-gold-soft p-3 text-sm">
          <BookX size={18} className="shrink-0 text-gold" aria-hidden />
          <span className="min-w-0 flex-1 font-medium">
            {t("Not finished", "অসমাপ্ত")}
            {page > 0 && (
              <span className="font-normal text-ink-soft">
                {" "}
                · {t("p.", "পৃ.")} {num(page)}
              </span>
            )}
          </span>
          <Button size="sm" variant="secondary" onClick={() => resumeReading(book.id)}>
            {t("Resume", "আবার পড়ুন")}
          </Button>
        </div>
      )}

      {caps.rate && (
      <div className="mt-2 flex flex-col items-center gap-1 border-t border-line pt-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
          {entry?.rating ? t("Rated", "রেটিং দিয়েছেন") : t("Rate", "রেটিং দিন")}
        </span>
        <StarInput value={entry?.rating ?? 0} onChange={(v) => rate(book.id, v === entry?.rating ? 0 : v, book.pages)} />
      </div>
      )}

      {(caps.log || caps.rate || caps.review) && (
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          role="switch"
          aria-checked={owned}
          onClick={() => {
            setOwned(book.id, !owned);
            toast(owned ? t("Removed from Owned", "নিজের কপি থেকে সরানো হয়েছে") : t("Added to Owned", "নিজের কপিতে যোগ হয়েছে"), owned ? "info" : "success");
          }}
          className={cn(
            "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors",
            owned ? "border-transparent bg-forest-soft text-forest" : "border-line text-ink-soft hover:bg-surface-2 hover:text-ink"
          )}
        >
          {owned ? <Check size={16} strokeWidth={2.6} aria-hidden /> : <PackageCheck size={16} aria-hidden />}
          {t("I own a copy", "আমার কপি আছে")}
        </button>
        {(caps.log || caps.review) && (
          <Button className="flex-1" onClick={() => setSheet("log")}>
            <PenLine size={18} aria-hidden /> {caps.log ? t("Review or log", "রিভিউ বা লগ") : t("Write a review", "রিভিউ লিখুন")}
          </Button>
        )}
      </div>
      )}

      <ShelvesSheet book={book} api={shelvesApi} open={sheet === "shelves"} onClose={() => setSheet(null)} />
      <LogSheet open={sheet === "log"} onClose={() => setSheet(null)} bookId={book.id} editions={editions} edition={edition} />
      {sheet === "progress" && <ProgressSheet book={book} open onClose={() => setSheet(null)} onFinish={() => setSheet("log")} />}
    </section>
  );
}

/** My shelves (user collections) with a checkbox each, plus "New shelf" and ownership. */
export function ShelvesSheet({
  book,
  api,
  open,
  onClose,
}: {
  book: Book;
  api: ShelvesApi;
  open: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, set, setOwned } = useLibrary();
  const { shelves, update, create } = api;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const entry = library[book.id];

  const add = () => {
    const n = name.trim();
    if (!n) return;
    create({ name: n, isPublic: true, color: shelfColors[shelves.length % shelfColors.length], bookIds: [book.id] });
    toast(t("Shelf created", "শেলফ তৈরি হয়েছে"), "success");
    setName("");
    setNaming(false);
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Add to shelf", "শেলফে রাখুন")}>
      {shelves.length === 0 && !naming && (
        <p className="py-4 text-center text-sm text-ink-soft">{t("No shelves yet", "এখনো শেলফ নেই")}</p>
      )}
      <ul className="flex flex-col">
        {shelves.map((s) => {
          const on = s.bookIds.includes(book.id);
          return (
            <li key={s.id}>
              <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-2 transition-colors hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => update(s.id, { bookIds: on ? s.bookIds.filter((b) => b !== book.id) : [...s.bookIds, book.id] })}
                  className="peer sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-md border-2 transition-colors peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-forest",
                    on ? "border-forest bg-forest text-on-forest" : "border-line-strong"
                  )}
                >
                  {on && <Check size={14} strokeWidth={3} />}
                </span>
                <span className="min-w-0 flex-1 truncate">{s.name}</span>
                {!s.isPublic && <Lock size={14} className="shrink-0 text-ink-soft" aria-label={t("Private", "ব্যক্তিগত")} />}
                <span className="shrink-0 text-xs tabular-nums text-ink-soft">{num(s.bookIds.length)}</span>
              </label>
            </li>
          );
        })}
      </ul>

      {naming ? (
        <form
          className="mt-2 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={SHELF_NAME_MAX}
            aria-label={t("Shelf name", "শেলফের নাম")}
            placeholder={t("Shelf name", "শেলফের নাম")}
            className={field}
          />
          <Button type="submit" disabled={!name.trim()}>
            {t("Create", "তৈরি")}
          </Button>
        </form>
      ) : (
        <Button variant="ghost" className="mt-2 w-full text-forest" onClick={() => setNaming(true)}>
          <Plus size={16} aria-hidden /> {t("New shelf", "নতুন শেলফ")}
        </Button>
      )}

      <div className="mt-3 border-t border-line pt-1">
        <Switch label={t("I own a copy", "আমার কপি আছে")} checked={isOwned(entry)} onChange={(v) => setOwned(book.id, v)} />
        {entry?.owned && (
          <Switch label={t("For sale", "বিক্রির জন্য")} checked={Boolean(entry.forSale)} onChange={(v) => set(book.id, { forSale: v })} />
        )}
      </div>
    </Sheet>
  );
}

/** Update reading progress. Reaching the last page marks it Read and calls `onFinish` (offer to log). */
export function ProgressSheet({
  book,
  open,
  onClose,
  onFinish,
}: {
  book: Book;
  open: boolean;
  onClose: () => void;
  onFinish?: () => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} title={book.title}>
      <ProgressForm book={book} onDone={onClose} onFinish={onFinish} />
    </Sheet>
  );
}

/** The progress form on its own (the + sheet uses it too). */
export function ProgressForm({ book, onDone, onFinish }: { book: Book; onDone: () => void; onFinish?: () => void }) {
  const t = useT();
  const num = useNum();
  const { library, set, logSession } = useLibrary();
  const toast = useToast();
  const start = library[book.id]?.page ?? 0;
  const [page, setPage] = useState(start);
  const [mode, setMode] = useState<"page" | "pct">("page");
  const [minutes, setMinutes] = useState(20);
  // A catalog book picked in the + sheet may have no page count yet: page number only, no %, and
  // "Finished" is its own button.
  const known = book.pages > 0;
  const last = known ? book.pages : Number.MAX_SAFE_INTEGER;
  const pct = known ? Math.round((page / book.pages) * 100) : 0;

  const setFromInput = (v: number) =>
    setPage(
      mode === "page" || !known
        ? Math.max(0, Math.min(last, v))
        : Math.round((Math.max(0, Math.min(100, v)) / 100) * book.pages)
    );
  const save = (finished: boolean) => {
    const done = finished || (known && page >= book.pages);
    set(book.id, { page: done && known ? book.pages : page, shelf: done ? "read" : "reading" });
    if (page > start) logSession(book.id, { date: Date.now(), pages: page - start, minutes });
    toast(done ? t("Finished! Marked as read", "শেষ! পড়া হয়েছে") : t("Progress saved", "অগ্রগতি সংরক্ষিত"), "success");
    if (done && onFinish) onFinish();
    else onDone();
  };

  return (
    <>
      {known && <div role="radiogroup" aria-label={t("Unit", "একক")} className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 text-sm">
        {(["page", "pct"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`h-9 rounded-full transition-colors ${mode === m ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
          >
            {m === "page" ? t("Page", "পৃষ্ঠা") : "%"}
          </button>
        ))}
      </div>}
      <div className="flex items-baseline gap-2">
        <input
          id="page"
          type="number"
          inputMode="numeric"
          aria-label={mode === "page" ? t("Page", "পৃষ্ঠা") : t("Percent", "শতাংশ")}
          min={0}
          max={!known ? undefined : mode === "page" ? book.pages : 100}
          value={mode === "page" || !known ? page : pct}
          onChange={(e) => setFromInput(Number(e.target.value) || 0)}
          className={`${field} w-28 text-2xl font-semibold`}
        />
        <span className="text-ink-soft">
          {!known ? t("page", "পৃষ্ঠা") : mode === "page" ? `/ ${num(book.pages)}` : `% · ${t("p.", "পৃ.")} ${num(page)}`}
        </span>
        <span className="ml-auto flex gap-1.5 self-center">
          {[1, 10].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPage((p) => Math.min(last, p + n))}
              disabled={page >= last}
              aria-label={t(`Add ${n} ${n === 1 ? "page" : "pages"}`, `আরও ${num(n)} পৃষ্ঠা`)}
              className="inline-flex h-10 min-w-11 items-center justify-center rounded-full border border-line bg-surface px-3 text-sm font-semibold tabular-nums text-forest transition hover:bg-surface-2 active:scale-95 disabled:opacity-40 motion-reduce:active:scale-100"
            >
              +{num(n)}
            </button>
          ))}
        </span>
      </div>
      {known && (
        <input
          type="range"
          min={0}
          max={book.pages}
          value={page}
          onChange={(e) => setPage(Number(e.target.value))}
          className="mt-4 w-full accent-[var(--forest)]"
          aria-label={t("Progress", "অগ্রগতি")}
        />
      )}
      <label className="mt-4 flex items-center justify-between text-sm">
        <span className="text-ink-soft">{t("Minutes read", "কত মিনিট পড়লেন")}</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          value={minutes}
          onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))}
          className={`${field} h-11 w-24 text-right`}
        />
      </label>
      <div className="mt-5 flex gap-2">
        <Button className="flex-1" onClick={() => save(false)}>
          {known && page >= book.pages ? t("Finish book", "বই শেষ") : t("Save", "সংরক্ষণ")}
        </Button>
        {!known && (
          <Button variant="secondary" onClick={() => save(true)}>
            {t("Finished", "শেষ করেছি")}
          </Button>
        )}
      </div>
    </>
  );
}
