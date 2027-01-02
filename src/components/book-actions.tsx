"use client";

// Book-page actions (docs/app/reading.md): one status (Reading, Read, Reading list), Shelves, "I own a
// copy", stars, the review and this book's own diary.

import { BookCheck, BookOpen, BookX, BookmarkCheck, BookmarkPlus, CalendarCheck, Check, Library, Lock, PackageCheck, PenLine, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { inReadingList, isNotFinished, isOwned, isRead, isReading, useLibrary } from "@/components/library-store";
import { shelfColors, useShelves } from "@/components/library/shelves-store";
import { useReading } from "@/components/library/use-reading";
import { CopyRow } from "@/components/library/your-copy";
import { BookDiary, DatesSheet } from "@/components/log/diary";
import { useFormatDate } from "@/components/log/review-card";
import { ReviewSheet, UpdateSheet, readySheets } from "@/components/log/sheets";
import { Sheet } from "@/components/sheet";
import { StarInput } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Button, Progress, Switch, cn, field } from "@/components/ui";
import type { Book } from "@/lib/mock-data";
import { BOOK_CAPS, type BookCaps, capsOf } from "@/lib/book-types";
import { type EditionChoice, copyPages, volumeLabel } from "@/lib/editions";
import { SHELF_NAME_MAX } from "@/lib/limits";
import { hasProgress, isFinish, isRereading, myReview, readLoses } from "@/lib/reading";

type ShelvesApi = ReturnType<typeof useShelves>;

/**
 * The actions card on the book page. Owns its sheets. `caps` (lib/book-types.ts) hides what the
 * book's type does not allow: a report or a magazine issue can only be shelved, and a book read in private
 * (`shared` false) says so; a sacred text has no "Not finished" either: nobody keeps score of it.
 */
export function BookActions({
  book,
  caps = BOOK_CAPS.book,
  editions,
  edition,
}: {
  book: Book;
  caps?: BookCaps;
  /** Catalog editions, for "Your copy" (D-072) and the review's "Edition you read" (D-034). */
  editions?: EditionChoice[];
  /** The edition on screen: the reader's copy once they start reading, unless they have one. */
  edition?: string;
}) {
  const t = useT();
  const num = useNum();
  const fmt = useFormatDate();
  const toast = useToast();
  const { library, logs, set } = useLibrary();
  const go = useReading();
  const shelvesApi = useShelves();
  const [sheet, setSheet] = useState<"shelves" | "review" | "update" | "copy" | "status" | "dates" | null>(null);
  const close = () => setSheet(null);
  const copies = book.type !== "scripture"; // its page has no editions: nothing about the reader's copy

  const entry = library[book.id];
  const mine = logs.filter((l) => l.bookId === book.id);
  const state = { entry, logs: mine };
  const read = entry?.shelf === "read";
  const listed = inReadingList(entry);
  const reading = isReading(entry);
  const dnf = isNotFinished(entry);
  const owned = isOwned(entry);
  const old = myReview(mine);
  const last = mine.find((l) => isFinish(l) && l.date);
  const inShelves = shelvesApi.shelves.filter((s) => s.bookIds.includes(book.id)).length;
  const page = entry?.page ?? 0;
  const onScreen = editions?.find((e) => e.id === (entry?.editionId ?? edition));
  // Until the reader has a copy or a page, the edition on screen stands in (demo books have no editions).
  const total = entry?.editionId || entry?.pages || reading || dnf ? copyPages(entry, book) : onScreen ? (onScreen.pages ?? 0) : book.pages;
  // "Read" is said of the book: not started, one volume's pages are not what was read (D-122).
  const readPages = !reading && !page && onScreen?.volume ? book.pages : total;
  const start = () => go.start(book.id, onScreen && { editionId: onScreen.id, pages: onScreen.pages ?? undefined });

  const toggle = (on: boolean) =>
    cn(
      "flex min-h-20 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl px-1 text-center text-xs font-medium leading-tight transition-colors sm:text-sm",
      on ? "bg-forest-soft text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    );

  return (
    <section aria-label={t("Your actions", "আপনার কাজ")} onPointerEnter={readySheets} onFocus={readySheets} className="stitch rounded-2xl border border-line bg-surface p-3 shadow-xs">
      <div className={caps.log ? "grid grid-cols-4 gap-1" : "grid grid-cols-1 gap-1"}>
        {caps.log && (
          <>
            {/* A second tap takes a stray status off; with something to lose, it asks first. */}
            <button type="button" aria-pressed={reading} className={toggle(reading)} onClick={() => (!reading ? start() : hasProgress(state) ? setSheet("status") : go.clear(book.id))}>
              <BookOpen size={24} aria-hidden />
              {isRereading(entry) ? t("Re-reading", "আবার পড়ছি") : t("Reading", "পড়ছি")}
            </button>
            <button type="button" aria-pressed={read} className={toggle(read)} onClick={() => (!read ? go.finish(book.id, readPages) : readLoses(state) ? setSheet("status") : go.clear(book.id))}>
              <BookCheck size={24} aria-hidden />
              {t("Read", "পড়েছি")}
            </button>
            <button type="button" aria-pressed={listed} className={toggle(listed)} onClick={() => (listed ? go.clear(book.id) : go.want(book.id))}>
              {listed ? <BookmarkCheck size={24} aria-hidden /> : <BookmarkPlus size={24} aria-hidden />}
              {t("Reading list", "পড়ার তালিকা")}
            </button>
          </>
        )}
        <button type="button" aria-haspopup="dialog" className={toggle(inShelves > 0)} onClick={() => setSheet("shelves")}>
          <Library size={24} aria-hidden />
          <span>
            {t("Shelves", "শেলফ")}
            {inShelves > 0 && <span className="tabular-nums"> · {num(inShelves)}</span>}
          </span>
        </button>
      </div>

      {caps.log && reading && (
        <div className="mt-2 rounded-xl bg-surface-2 p-3 motion-safe:animate-[rise-in_260ms_ease-out]">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm">
                {entry?.editionId && onScreen?.volume && `${volumeLabel(onScreen.volume, t, num)} · `}
                {t("p.", "পৃ.")} <b className="tabular-nums">{num(page)}</b>
                {total > 0 && <span className="text-ink-soft"> / {num(total)}</span>}
              </p>
              {total > 0 && <Progress value={(page / total) * 100} className="mt-1.5" />}
            </div>
            <Button size="sm" onClick={() => setSheet("update")} aria-haspopup="dialog">
              {t("Update", "আপডেট")}
            </Button>
          </div>
          {copies && (
            <div className="-mx-1 mt-1">
              <CopyRow book={book} editions={editions} onChange={() => setSheet("copy")} />
            </div>
          )}
          {(caps.shared || caps.rate) && (
            <button type="button" onClick={() => go.stop(book.id)} className="mt-2 inline-flex h-9 items-center gap-1 rounded-full px-2 text-xs font-medium text-ink-soft hover:bg-surface hover:text-ink">
              <BookX size={14} aria-hidden /> {t("Not finished", "অসমাপ্ত")}
            </button>
          )}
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
          <Button size="sm" variant="secondary" onClick={start}>
            {t("Resume", "আবার পড়ুন")}
          </Button>
        </div>
      )}

      {caps.log && isRead(entry) && (
        <button type="button" aria-haspopup="dialog" onClick={() => setSheet("dates")} className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl bg-surface-2 px-3 text-left text-sm hover:brightness-97">
          <CalendarCheck size={16} className="shrink-0 text-ink-soft" aria-hidden />
          <span className="min-w-0 flex-1">{last ? t(`Read ${fmt(last.date)}`, `পড়েছি ${fmt(last.date)}`) : t("Read before", "আগে পড়েছি")}</span>
          <span className="shrink-0 font-medium text-forest">{last ? t("Dates", "তারিখ") : t("Add date", "তারিখ দিন")}</span>
        </button>
      )}

      {caps.rate && (
        <div className="mt-2 flex flex-col items-center gap-1 border-t border-line pt-3">
          <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {entry?.rating ? t("Your stars", "আপনার রেটিং") : t("Rate", "রেটিং দিন")}
          </span>
          <StarInput value={entry?.rating ?? 0} onChange={(v) => go.rate(book.id, v === entry?.rating ? 0 : v)} />
        </div>
      )}

      {!caps.shared && (
        <p className="mt-2 flex items-center gap-1.5 px-1 text-xs text-ink-soft">
          <Lock size={13} aria-hidden />{" "}
          {caps.rate ? t("Only you see your reading and stars", "আপনার পড়া ও রেটিং শুধু আপনি দেখেন") : t("Only you see that you read it", "আপনি পড়ছেন, তা শুধু আপনি দেখেন")}
        </p>
      )}

      {copies && (caps.log || caps.rate || caps.review) && (
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={owned}
            onClick={() => {
              set(book.id, { owned: !owned });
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
          {caps.review && (
            <Button className="min-w-0 flex-1" onClick={() => setSheet("review")}>
              <PenLine size={18} aria-hidden /> {old ? t("Edit review", "রিভিউ বদলান") : t("Write a review", "রিভিউ লিখুন")}
            </Button>
          )}
        </div>
      )}

      {caps.log && <BookDiary book={book} onAdd={() => setSheet("update")} />}

      <ShelvesSheet book={book} api={shelvesApi} open={sheet === "shelves"} onClose={close} />
      {caps.review && <ReviewSheet open={sheet === "review"} onClose={close} bookId={book.id} editions={editions} edition={edition} />}
      {(sheet === "update" || sheet === "copy") && <UpdateSheet key={sheet} book={book} editions={editions} atCopy={sheet === "copy"} open onClose={close} onFinish={caps.review ? () => setSheet("review") : undefined} />}
      <DatesSheet book={book} open={sheet === "dates"} onClose={close} />
      <StatusSheet book={book} caps={caps} open={sheet === "status"} onClose={close} total={total} />
    </section>
  );
}

/** The status that is on was tapped again, and there is something to lose: say what the reader can do. */
export function StatusSheet({ book, caps, open, onClose, total }: { book: Book; caps: BookCaps; open: boolean; onClose: () => void; total: number }) {
  const t = useT();
  const num = useNum();
  const { library, logs } = useLibrary();
  const go = useReading();
  const e = library[book.id];
  const mine = logs.filter((l) => l.bookId === book.id);
  const dates = mine.filter((l) => isFinish(l) && l.date).length;
  const read = e?.shelf === "read";
  const row = (icon: React.ReactNode, label: string, act: () => void, danger = false) => (
    <button
      type="button"
      onClick={() => {
        onClose();
        act();
      }}
      className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2", danger && "text-danger")}
    >
      {icon} {label}
    </button>
  );
  const goes = [
    e?.rating && caps.rate ? t("your stars", "রেটিং") : null,
    mine.some((l) => l.review) ? t("your review", "রিভিউ") : null,
    dates ? t(`${dates === 1 ? "the date" : `${dates} dates`}`, `${num(dates)}টি তারিখ`) : null,
  ].filter(Boolean);
  return (
    <Sheet open={open} onClose={onClose} title={read ? t("Read", "পড়েছি") : t("Reading", "পড়ছি")}>
      {read ? (
        <>
          {row(<BookOpen size={18} aria-hidden />, t("Read it again", "আবার পড়ব"), () => go.start(book.id))}
          {row(<Trash2 size={18} aria-hidden />, t("Take it out of Read", "পড়া বই থেকে সরান"), () => go.clear(book.id), true)}
          {goes.length > 0 && <p className="px-3 pt-1 text-sm text-ink-soft">{t(`Also removes ${goes.join(", ")}.`, `সঙ্গে মুছে যাবে: ${goes.join(", ")}।`)}</p>}
        </>
      ) : (
        <>
          {row(<BookCheck size={18} aria-hidden />, t("Finished", "শেষ করেছি"), () => go.finish(book.id, total))}
          {(caps.shared || caps.rate) && row(<BookX size={18} aria-hidden />, isRereading(e) ? t("Stop re-reading", "আবার পড়া থামান") : t("Not finished", "অসমাপ্ত"), () => go.stop(book.id))}
          {row(<BookmarkPlus size={18} aria-hidden />, t("Later: back to the Reading list", "পরে পড়ব: পড়ার তালিকায়"), () => go.want(book.id))}
          {row(<Trash2 size={18} aria-hidden />, t("I'm not reading this", "এটি পড়ছি না"), () => go.clear(book.id), true)}
        </>
      )}
    </Sheet>
  );
}

/** My shelves (user collections) with a checkbox each, plus "New shelves" and ownership. */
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
  const { library, set } = useLibrary();
  const { shelves, update, create } = api;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const entry = library[book.id];
  const { shared } = capsOf(book.type);

  const add = () => {
    const n = name.trim();
    if (!n) return;
    create({ name: n, isPublic: true, color: shelfColors[shelves.length % shelfColors.length], bookIds: [book.id] });
    toast(t("Shelves created", "শেলফ তৈরি হয়েছে"), "success");
    setName("");
    setNaming(false);
  };

  return (
    <Sheet open={open} onClose={onClose} title={t("Add to shelves", "শেলফে রাখুন")}>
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
            aria-label={t("Name", "শেলফের নাম")}
            placeholder={t("Name", "শেলফের নাম")}
            className={field}
          />
          <Button type="submit" disabled={!name.trim()}>
            {t("Create", "তৈরি")}
          </Button>
        </form>
      ) : (
        <Button variant="ghost" className="mt-2 w-full text-forest" onClick={() => setNaming(true)}>
          <Plus size={16} aria-hidden /> {t("New shelves", "নতুন শেলফ")}
        </Button>
      )}

      {!shared && (
        <p className="mt-3 flex items-center gap-1.5 px-1 text-xs text-ink-soft">
          <Lock size={13} aria-hidden /> {t("On public shelves, only you see it", "পাবলিক শেলফেও শুধু আপনি দেখেন")}
        </p>
      )}
      <div className={cn("mt-3 border-t border-line pt-1", book.type === "scripture" && "hidden")}>
        <Switch label={t("I own a copy", "আমার কপি আছে")} checked={isOwned(entry)} onChange={(v) => set(book.id, { owned: v })} />
        {entry?.owned && (shared || entry.forSale) && (
          <Switch label={t("For sale", "বিক্রির জন্য")} checked={Boolean(entry.forSale)} onChange={(v) => set(book.id, { forSale: v })} />
        )}
      </div>
    </Sheet>
  );
}
