"use client";

// The + button (D-027, owner revision): one sheet with Progress | Review | Highlight.
// It remembers the last tab on this device; the first time it opens on Progress if a
// book is in Reading, else Review. Anywhere can open it with openAdd(tab, bookId).

import { BookOpen, ChevronRight, Highlighter, PenLine, TrendingUp } from "lucide-react";
import { useEffect, useState } from "react";
import { ProgressForm } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { HighlightForm } from "@/components/highlights/highlight-ui";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { LogForm } from "@/components/log/log-sheet";
import { Sheet } from "@/components/sheet";
import { type Book, getBook } from "@/lib/mock-data";

export type AddTab = "progress" | "review" | "highlight";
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
    { id: "review", en: "Review", bn: "রিভিউ", icon: PenLine },
    { id: "highlight", en: "Highlight", bn: "হাইলাইট", icon: Highlighter },
  ];
  const close = () => setOpen(false);

  return (
    <Sheet open={open} onClose={close} title={t("Add", "যোগ করুন")}>
      <div role="tablist" aria-label={t("What to add", "কী যোগ করবেন")} className="mb-4 grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1 text-sm">
        {tabs.map(({ id, en, bn, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => pick(id)}
            className={`flex h-10 items-center justify-center gap-1.5 rounded-full transition-colors ${
              tab === id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"
            }`}
          >
            <Icon size={15} aria-hidden /> {t(en, bn)}
          </button>
        ))}
      </div>
      <div role="tabpanel" key={`${session}-${tab}`}>
        {tab === "progress" ? (
          <ProgressTab bookId={bookId} onDone={close} onFinish={(id) => openAdd("review", id)} />
        ) : tab === "review" ? (
          <LogForm initialBookId={bookId} onDone={close} />
        ) : (
          <HighlightForm initialBookId={bookId} onDone={close} />
        )}
      </div>
    </Sheet>
  );
}

function ProgressTab({ bookId, onDone, onFinish }: { bookId?: string; onDone: () => void; onFinish: (id: string) => void }) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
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
          <BookCover book={book} size="sm" />
          <span className="min-w-0 flex-1 truncate font-serif text-lg">{book.title}</span>
          {reading.length > 1 && <span className="text-sm text-forest">{t("Change", "বদলান")}</span>}
        </button>
        <ProgressForm book={book} onDone={onDone} onFinish={() => onFinish(book.id)} />
      </>
    );

  if (!reading.length)
    return (
      <p className="flex flex-col items-center gap-2 py-6 text-center text-sm text-ink-soft">
        <BookOpen size={22} aria-hidden />
        {t("Nothing in Reading. Start a book from its page.", "এখন কোনো বই পড়ছেন না। বইয়ের পাতা থেকে শুরু করুন।")}
      </p>
    );

  return (
    <ul className="flex flex-col">
      {reading.map((b) => {
        const page = library[b.id]?.page ?? 0;
        return (
          <li key={b.id}>
            <button type="button" onClick={() => setBook(b)} className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2">
              <BookCover book={b} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{b.title}</span>
                <span className="block text-sm text-ink-soft">
                  {t("p.", "পৃ.")} {num(page)} / {num(b.pages)}
                </span>
              </span>
              <ChevronRight size={18} className="text-ink-soft" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
