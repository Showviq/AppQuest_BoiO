"use client";

// My highlights (D-027), a Library section. Default: all of mine, sorted Recent / Oldest /
// Most hearted / By book (grouped under book headers). The book picker shows one book's highlights in page
// order (?book=). Filter Public / Private / All. Filters live in the URL.

import { Globe, Highlighter, Lock, Plus, Users } from "lucide-react";
import Link from "@/components/link";
import { Suspense, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { BookFilter, ByBook, useQueryState } from "@/components/highlights/highlight-lists";
import { HighlightBookPicker, HighlightCard, HighlightForm } from "@/components/highlights/highlight-ui";
import { useHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { useHearts } from "@/components/social/hearts";
import { LibraryNav } from "@/components/library/library-nav";
import { Sheet } from "@/components/sheet";
import { BackButton, Button, EmptyState, PageTitle, SkeletonList, field } from "@/components/ui";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";

type Sort = "recent" | "oldest" | "hearts" | "book";
type Vis = "all" | "public" | "private";

export default function HighlightsPage() {
  return (
    <Suspense>
      <MyHighlights />
    </Suspense>
  );
}

function MyHighlights() {
  const t = useT();
  const num = useNum();
  const q = useQueryState();
  const { highlights, ready } = useHighlights();
  const [open, setOpen] = useState(false);
  const [picker, setPicker] = useState(false);
  const { count } = useHearts();

  const sort = (["oldest", "hearts", "book"].includes(q.get("sort") ?? "") ? q.get("sort") : "recent") as Sort;
  const vis = (["public", "private"].includes(q.get("vis") ?? "") ? q.get("vis") : "all") as Vis;
  const bookId = q.get("book");
  const book = bookId ? getBook(bookId) : undefined;

  const counts = new Map<string, number>();
  for (const h of highlights) counts.set(h.bookId, (counts.get(h.bookId) ?? 0) + 1);
  const filtered = highlights.filter((h) => (vis === "all" || h.visibility === vis) && (!bookId || h.bookId === bookId));
  const list = bookId
    ? [...filtered].sort((a, b) => (a.page ?? 1e9) - (b.page ?? 1e9) || a.created - b.created)
    : [...filtered].sort((a, b) =>
        sort === "oldest" ? a.created - b.created : sort === "hearts" ? count("highlight", b.id) - count("highlight", a.id) || b.created - a.created : b.created - a.created,
      );

  return (
    <>
      <BackButton href="/library" />
      <PageTitle
        action={
          <Button size="sm" className="min-h-10" onClick={() => setOpen(true)}>
            <Plus size={16} aria-hidden /> {t("New", "নতুন")}
          </Button>
        }
      >
        {t("Highlights", "হাইলাইট")}
      </PageTitle>
      <LibraryNav />

      {!ready ? (
        <SkeletonList rows={3} />
      ) : highlights.length === 0 ? (
        <EmptyState
          icon={Highlighter}
          title={t("No highlights yet", "এখনো কোনো হাইলাইট নেই")}
          action={
            <Button size="sm" onClick={() => setOpen(true)}>
              {t("Add a highlight", "হাইলাইট যোগ করুন")}
            </Button>
          }
        />
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <BookFilter book={book?.title} onOpen={() => setPicker(true)} onClear={() => q.set({ book: null })} />
            {!bookId && (
              <label>
                <span className="sr-only">{t("Sort", "সাজান")}</span>
                <select value={sort} onChange={(e) => q.set({ sort: e.target.value === "recent" ? null : e.target.value })} className={`${field} h-9 w-auto rounded-full py-0 pr-8 text-sm`}>
                  <option value="recent">{t("Recent", "সাম্প্রতিক")}</option>
                  <option value="oldest">{t("Oldest", "পুরনো আগে")}</option>
                  <option value="hearts">{t("Most hearted", "সবচেয়ে বেশি হার্ট")}</option>
                  <option value="book">{t("By book", "বই অনুযায়ী")}</option>
                </select>
              </label>
            )}
            <div role="radiogroup" aria-label={t("Who can see", "কারা দেখতে পান")} className="ml-auto inline-flex rounded-full border border-line bg-surface p-0.5">
              {(
                [
                  ["all", t("All", "সব"), Users],
                  ["public", t("Public", "পাবলিক"), Globe],
                  ["private", t("Private", "প্রাইভেট"), Lock],
                ] as const
              ).map(([v, label, Icon]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={vis === v}
                  onClick={() => q.set({ vis: v === "all" ? null : v })}
                  className={`inline-flex h-8 items-center gap-1 rounded-full px-3 text-xs font-medium ${vis === v ? "bg-forest text-on-forest" : "text-ink-soft hover:text-ink"}`}
                >
                  {v !== "all" && <Icon size={13} aria-hidden />} {label}
                </button>
              ))}
            </div>
          </div>

          {book && (
            <Link href={bookHref(book.id)} className="mb-4 flex items-center gap-3 rounded-2xl bg-surface-2 p-3 hover:brightness-95">
              <span className="w-10 shrink-0">
                <BookCover book={book} size="sm" fill />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-lg leading-tight">{book.title}</span>
                <span className="text-xs text-ink-soft">
                  {t(`${list.length} highlights · by page`, `${num(list.length)}টি হাইলাইট · পৃষ্ঠা অনুযায়ী`)}
                </span>
              </span>
            </Link>
          )}

          {list.length === 0 ? (
            <EmptyState compact icon={Highlighter} title={t("Nothing here", "এখানে কিছু নেই")} />
          ) : sort === "book" && !bookId ? (
            <ByBook list={list} counts={counts} />
          ) : (
            <ul className="flex flex-col gap-4">
              {list.map((h) => (
                <li key={h.id}>
                  <HighlightCard h={h} showBook={!bookId} />
                </li>
              ))}
            </ul>
          )}

          <p className="mt-6 text-center text-sm">
            <Link href="/highlights/browse" className="font-medium text-forest hover:underline">
              {t("Browse other readers' highlights", "অন্য পাঠকদের হাইলাইট দেখুন")}
            </Link>
          </p>
        </>
      )}

      <HighlightBookPicker open={picker} onClose={() => setPicker(false)} counts={counts} title={t("My highlighted books", "আমার হাইলাইট করা বই")} onPick={(id) => q.set({ book: id })} />
      <Sheet open={open} onClose={() => setOpen(false)} title={t("New highlight", "নতুন হাইলাইট")}>
        {open && <HighlightForm initialBookId={bookId ?? undefined} onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}
