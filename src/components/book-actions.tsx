"use client";

// Book-page actions (Letterboxd model, D-018): one-tap Read and Reading list,
// Shelf (user collections), rating (marks Read), and "Review or log".

import { BookCheck, BookOpen, BookmarkCheck, BookmarkPlus, Check, ChevronRight, Library, Lock, PenLine, Plus } from "lucide-react";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { type Ownership, inReadingList, isRead, ownershipLabels, useLibrary } from "@/components/library-store";
import { shelfColors, useShelves } from "@/components/library/shelves-store";
import { LogSheet } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { StarInput } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Button, Progress, Switch, cn, field } from "@/components/ui";
import type { Book } from "@/lib/mock-data";

type ShelvesApi = ReturnType<typeof useShelves>;
const ownershipBn: Record<Ownership, string> = { owned: "নিজের কপি", forSale: "বিক্রির জন্য" };

/** The actions card on the book page. Owns its sheets. */
export function BookActions({ book }: { book: Book }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, toggleRead, toggleReadingList, rate } = useLibrary();
  const shelvesApi = useShelves();
  const [sheet, setSheet] = useState<"shelves" | "log" | "progress" | null>(null);

  const entry = library[book.id];
  const read = isRead(entry);
  const listed = inReadingList(entry);
  const reading = entry?.shelf === "reading" || entry?.shelf === "rereading";
  const inShelves = shelvesApi.shelves.filter((s) => s.bookIds.includes(book.id)).length;

  const toggle = (on: boolean) =>
    cn(
      "flex min-h-20 flex-col items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-medium transition-colors",
      on ? "bg-forest-soft text-forest" : "text-ink-soft hover:bg-surface-2 hover:text-ink"
    );

  return (
    <section aria-label={t("Your actions", "আপনার কাজ")} className="stitch rounded-2xl border border-line bg-surface p-3 shadow-xs">
      <div className="grid grid-cols-3 gap-1">
        <button
          type="button"
          aria-pressed={read}
          className={toggle(read)}
          onClick={() => {
            toggleRead(book.id, book.pages);
            toast(read ? t("Unmarked", "সরানো হয়েছে") : t("Marked read", "পড়া হয়েছে"), read ? "info" : "success");
          }}
        >
          <BookCheck size={26} aria-hidden />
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
          {listed ? <BookmarkCheck size={26} aria-hidden /> : <BookmarkPlus size={26} aria-hidden />}
          {listed ? t("In list", "তালিকায়") : t("Reading list", "পড়ার তালিকা")}
        </button>
        <button type="button" aria-haspopup="dialog" className={toggle(inShelves > 0)} onClick={() => setSheet("shelves")}>
          <Library size={26} aria-hidden />
          <span>
            {t("Shelf", "শেলফ")}
            {inShelves > 0 && <span className="tabular-nums"> · {num(inShelves)}</span>}
          </span>
        </button>
      </div>

      <div className="mt-2 flex flex-col items-center gap-1 border-t border-line pt-3">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
          {entry?.rating ? t("Rated", "রেটিং দিয়েছেন") : t("Rate", "রেটিং দিন")}
        </span>
        <StarInput value={entry?.rating ?? 0} onChange={(v) => rate(book.id, v === entry?.rating ? 0 : v, book.pages)} />
      </div>

      {reading && entry && (
        <button
          type="button"
          onClick={() => setSheet("progress")}
          className="mt-3 flex w-full items-center gap-3 rounded-xl bg-surface-2 px-3 py-2.5 text-left transition-colors hover:brightness-95"
        >
          <BookOpen size={18} className="shrink-0 text-forest" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span>
                {t("Page", "পৃষ্ঠা")} {num(entry.page)} <span className="text-ink-soft">/ {num(book.pages)}</span>
              </span>
              <span className="font-medium text-forest">{t("Update", "আপডেট")}</span>
            </span>
            <Progress value={(entry.page / book.pages) * 100} className="mt-1.5" />
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
        </button>
      )}

      <Button className="mt-3 w-full" onClick={() => setSheet("log")}>
        <PenLine size={18} aria-hidden /> {t("Review or log", "রিভিউ বা লগ")}
      </Button>

      <ShelvesSheet book={book} api={shelvesApi} open={sheet === "shelves"} onClose={() => setSheet(null)} />
      <LogSheet open={sheet === "log"} onClose={() => setSheet(null)} bookId={book.id} />
      {sheet === "progress" && <ProgressSheet book={book} open onClose={() => setSheet(null)} />}
    </section>
  );
}

/** My shelves (user collections) with a checkbox each, plus "New shelf". */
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
  const toast = useToast();
  const { library, set } = useLibrary();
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
                <span className="shrink-0 text-xs tabular-nums text-ink-soft">{s.bookIds.length}</span>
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
            maxLength={60}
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

      {entry && (
        <div className="mt-3 border-t border-line pt-1">
          {(Object.keys(ownershipLabels) as Ownership[]).map((k) => (
            <Switch
              key={k}
              label={t(ownershipLabels[k], ownershipBn[k])}
              checked={Boolean(entry[k])}
              onChange={(v) => set(book.id, { [k]: v })}
            />
          ))}
        </div>
      )}
    </Sheet>
  );
}

export function ProgressSheet({ book, open, onClose }: { book: Book; open: boolean; onClose: () => void }) {
  const { library, set, logSession } = useLibrary();
  const toast = useToast();
  const start = library[book.id]?.page ?? 0;
  const [page, setPage] = useState(start);
  const [mode, setMode] = useState<"page" | "pct">("page");
  const [minutes, setMinutes] = useState(20);
  const pct = Math.round((page / book.pages) * 100);

  const setFromInput = (v: number) =>
    setPage(
      mode === "page"
        ? Math.max(0, Math.min(book.pages, v))
        : Math.round((Math.max(0, Math.min(100, v)) / 100) * book.pages)
    );

  return (
    <Sheet open={open} onClose={onClose} title={book.title}>
      <div role="radiogroup" aria-label="Unit" className="mb-3 grid grid-cols-2 gap-1 rounded-full bg-surface-2 p-1 text-sm">
        {(["page", "pct"] as const).map((m) => (
          <button
            key={m}
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={`h-9 rounded-full transition-colors ${mode === m ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
          >
            {m === "page" ? "Page" : "%"}
          </button>
        ))}
      </div>
      <div className="flex items-baseline gap-2">
        <input
          id="page"
          type="number"
          inputMode="numeric"
          aria-label={mode === "page" ? "Page" : "Percent"}
          min={0}
          max={mode === "page" ? book.pages : 100}
          value={mode === "page" ? page : pct}
          onChange={(e) => setFromInput(Number(e.target.value) || 0)}
          className={`${field} w-28 text-2xl font-semibold`}
        />
        <span className="text-ink-soft">{mode === "page" ? `/ ${book.pages}` : `% · p. ${page}`}</span>
      </div>
      <input
        type="range"
        min={0}
        max={book.pages}
        value={page}
        onChange={(e) => setPage(Number(e.target.value))}
        className="mt-4 w-full accent-[var(--forest)]"
        aria-label="Progress"
      />
      <label className="mt-4 flex items-center justify-between text-sm">
        <span className="text-ink-soft">Minutes read</span>
        <input
          type="number"
          inputMode="numeric"
          min={0}
          value={minutes}
          onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))}
          className={`${field} h-11 w-24 text-right`}
        />
      </label>
      <Button
        className="mt-5 w-full"
        onClick={() => {
          const done = page >= book.pages;
          set(book.id, { page, shelf: done ? "read" : "reading" });
          if (page > start) logSession(book.id, { date: Date.now(), pages: page - start, minutes });
          toast(done ? "Marked as read" : "Progress saved", "success");
          onClose();
        }}
      >
        Save
      </Button>
    </Sheet>
  );
}

