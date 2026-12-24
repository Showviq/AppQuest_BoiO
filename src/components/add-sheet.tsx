"use client";

// The + button (D-027, owner revision): one sheet with Progress | Diary | Review | Highlight,
// and below them the way to writing: Studio and my publisher pages (D-088). Each searches
// the catalog for its book (D-059); Progress can also put a found book in Reading.
// It remembers the last tab on this device; the first time it opens on Progress if a
// book is in Reading, else Review. Anywhere can open it with openAdd(tab, bookId).

import { BookOpen, Building2, ChevronRight, Feather, Highlighter, NotebookPen, PenLine, Plus, Search, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useBookSearch } from "@/components/book-search";
import { guestMay } from "@/components/guest-gate";
import { ProgressForm } from "@/components/book-actions";
import { copyPages } from "@/lib/editions";
import { BookCover } from "@/components/book-cover";
import { MyCover } from "@/components/library/my-cover";
import { HighlightForm } from "@/components/highlights/highlight-ui";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { RequestBookLink } from "@/components/catalog/book-request";
import { DiaryForm, type DiaryKind } from "@/components/log/diary-form";
import { LogForm } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { useMyPublishers } from "@/components/studio/my-publishers";
import { useToast } from "@/components/toast";
import { Button, Chip, IconButton, searchField } from "@/components/ui";
import { bookHref, publisherHref } from "@/lib/links";
import { type Book, getBook, rememberBook } from "@/lib/mock-data";

export type AddTab = "progress" | "diary" | "review" | "highlight";
const KEY = "boio-add-tab";
const EVENT = "boio:add";

/** Open the + sheet from anywhere (e.g. Home's Continue card). */
export function openAdd(tab?: AddTab, bookId?: string) {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { tab, bookId } }));
}

/** Mounted once (in the nav). */
export function AddSheet() {
  const t = useT();
  const { library } = useLibrary();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<AddTab>("review");
  const [bookId, setBookId] = useState<string | undefined>();
  const [session, setSession] = useState(0);

  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ tab?: AddTab; bookId?: string }>).detail ?? {};
      // Signed out: ask before the sheet opens, so nothing typed is lost (D-060).
      if (!guestMay("mine", () => openAdd(d.tab, d.bookId))) return;
      let next = d.tab;
      if (!next) {
        try {
          next = (localStorage.getItem(KEY) as AddTab | null) ?? undefined;
        } catch {}
      }
      next ??= Object.values(library).some((x) => x.shelf === "reading") ? "progress" : "review";
      setTab(next);
      setBookId(d.bookId);
      setSession((n) => n + 1);
      setOpen(true);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [library]);

  const pick = (id: AddTab) => {
    setTab(id);
    setBookId(undefined);
    try {
      localStorage.setItem(KEY, id);
    } catch {}
  };

  const tabs: { id: AddTab; en: string; bn: string; icon: typeof PenLine }[] = [
    { id: "progress", en: "Progress", bn: "অগ্রগতি", icon: TrendingUp },
    { id: "diary", en: "Diary", bn: "ডায়েরি", icon: NotebookPen },
    { id: "review", en: "Review", bn: "রিভিউ", icon: PenLine },
    { id: "highlight", en: "Highlight", bn: "হাইলাইট", icon: Highlighter },
  ];
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onClose={close} title={t("Add", "যোগ করুন")}>
      <div role="tablist" aria-label={t("What to add", "কী যোগ করবেন")} className="mb-4 grid grid-cols-4 gap-1 rounded-2xl bg-surface-2 p-1 text-xs">
        {tabs.map(({ id, en, bn, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => pick(id)}
            className={`flex h-13 min-w-0 flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
              tab === id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Icon size={17} aria-hidden /> {t(en, bn)}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={`${session}-${tab}`}>
        {tab === "progress" ? (
          <ProgressTab bookId={bookId} onDone={close} onFinish={(id) => openAdd("review", id)} />
        ) : tab === "diary" ? (
          <DiaryTab bookId={bookId} onDone={close} />
        ) : tab === "review" ? (
          <LogForm initialBookId={bookId} onDone={close} />
        ) : (
          <HighlightForm initialBookId={bookId} onDone={close} />
        )}
      </div>
      <WriteLinks onGo={close} />
    </Sheet>
  );
}

function DiaryTab({ bookId, onDone }: { bookId?: string; onDone: () => void }) {
  const t = useT();
  const [kind, setKind] = useState<DiaryKind>("session");
  return (
    <>
      <div className="mb-4 flex gap-2" role="group" aria-label={t("Diary", "ডায়েরি")}>
        <Chip active={kind === "session"} onClick={() => setKind("session")}>
          {t("Reading session", "পড়ার সেশন")}
        </Chip>
        <Chip active={kind === "note"} onClick={() => setKind("note")}>
          {t("Note", "নোট")}
        </Chip>
      </div>
      <DiaryForm kind={kind} bookId={bookId} onDone={onDone} />
    </>
  );
}

/** Not about a book I read: writing goes to Studio, a publisher's work to its page. */
function WriteLinks({ onGo }: { onGo: () => void }) {
  const t = useT();
  const publishers = useMyPublishers();
  const link = "inline-flex min-h-10 min-w-0 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-ink-soft hover:bg-surface-2 hover:text-ink";
  return (
    <div className="mt-5 flex flex-wrap justify-center gap-1 border-t border-line pt-3">
      <Link href="/studio" onClick={onGo} className={link}>
        <Feather size={15} className="shrink-0" aria-hidden /> {t("Write a piece", "রচনা লিখুন")}
      </Link>
      {publishers.map((p) => (
        <Link key={p.id} href={`${publisherHref(p.slug ?? p.id)}?tab=manage`} onClick={onGo} className={link}>
          <Building2 size={15} className="shrink-0" aria-hidden /> <span className="truncate">{p.name}</span>
        </Link>
      ))}
    </div>
  );
}

/**
 * Progress: my books in Reading, plus a search of the catalog. In a result the book itself opens its
 * page; the + beside it puts the book in Reading and opens its progress form (D-059).
 */
function ProgressTab({ bookId, onDone, onFinish }: { bookId?: string; onDone: () => void; onFinish: (id: string) => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, set } = useLibrary();
  const [q, setQ] = useState("");
  const search = useBookSearch(q);
  const reading = Object.entries(library)
    .filter(([, e]) => e.shelf === "reading")
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id]) => getBook(id))
    .filter((b): b is Book => Boolean(b));
  const [book, setBook] = useState<Book | undefined>(() => (bookId ? getBook(bookId) : reading.length === 1 ? reading[0] : undefined));

  if (book)
    return (
      <>
        <button type="button" onClick={() => setBook(undefined)} className="mb-3 flex w-full items-center gap-3 rounded-2xl bg-surface-2 p-3 text-left">
          <MyCover book={book} size="sm" />
          <span className="min-w-0 flex-1 truncate font-serif text-lg">{book.title}</span>
          <span className="text-sm text-forest">{t("Change", "বদলান")}</span>
        </button>
        <ProgressForm book={book} onDone={onDone} onFinish={() => onFinish(book.id)} />
      </>
    );

  const start = (b: Book) => {
    rememberBook(b);
    set(b.id, { shelf: "reading" });
    toast(t("Added to Reading", "পড়ছি-তে যোগ হলো"), "success");
    setBook(b);
  };
  const searching = Boolean(q.trim());

  return (
    <div>
      <label className="relative block">
        <span className="sr-only">{t("Search books", "বই খুঁজুন")}</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Add a book: title or author", "বই যোগ করুন: নাম বা লেখক")}
          className={searchField}
          autoComplete="off"
        />
      </label>

      {searching ? (
        <ul className="mt-2 flex flex-col" aria-live="polite">
          {search.books.map((b) => {
            const shelf = library[b.id]?.shelf;
            return (
              <li key={b.id} className="flex items-center gap-2">
                <Link
                  href={bookHref(b.slug ?? b.id)}
                  onClick={() => {
                    rememberBook(b);
                    onDone();
                  }}
                  className="flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2"
                >
                  <BookCover book={b} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif">{b.title}</span>
                    <span className="block truncate text-sm text-ink-soft">
                      {b.author}
                      {b.year ? <> · {num(b.year)}</> : null}
                    </span>
                  </span>
                </Link>
                {shelf === "reading" ? (
                  <Button size="sm" variant="secondary" onClick={() => setBook(b)}>
                    {t("Update", "হালনাগাদ")}
                  </Button>
                ) : (
                  <IconButton
                    label={t(`Add ${b.titleAlt} to Reading`, `${b.title} পড়ছি-তে যোগ করুন`)}
                    onClick={() => start(b)}
                    className="shrink-0 bg-lime text-on-lime hover:brightness-105"
                  >
                    <Plus size={20} strokeWidth={2.5} aria-hidden />
                  </IconButton>
                )}
              </li>
            );
          })}
          {search.books.length === 0 && !search.busy && (
            <li className="flex flex-col items-center py-4 text-sm text-ink-soft">
              {t("No books found", "কোনো বই পাওয়া যায়নি")}
              <RequestBookLink title={q} onClick={onDone} />
            </li>
          )}
        </ul>
      ) : reading.length === 0 ? (
        <p className="flex flex-col items-center gap-2 py-6 text-center text-sm text-ink-soft">
          <BookOpen size={22} aria-hidden />
          {t("Nothing in Reading. Search to add a book.", "এখন কোনো বই পড়ছেন না। খুঁজে বই যোগ করুন।")}
        </p>
      ) : (
        <>
          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("Reading", "পড়ছি")}</p>
          <ul className="mt-1 flex flex-col">
            {reading.map((b) => {
              const page = library[b.id]?.page ?? 0;
              const total = copyPages(library[b.id], b);
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => setBook(b)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2">
                    <MyCover book={b} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif">{b.title}</span>
                      <span className="block text-sm text-ink-soft">
                        {t("p.", "পৃ.")} {num(page)}
                        {total > 0 && <> / {num(total)}</>}
                      </span>
                    </span>
                    <ChevronRight size={18} className="text-ink-soft" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
