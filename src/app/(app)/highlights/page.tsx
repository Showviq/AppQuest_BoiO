"use client";

// My highlights (D-027), a Library section: newest first, filter by book.

import { Highlighter, Plus } from "lucide-react";
import { useState } from "react";
import { HighlightCard, HighlightForm } from "@/components/highlights/highlight-ui";
import { useHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { LibraryNav } from "@/components/library/library-nav";
import { Sheet } from "@/components/sheet";
import { BackButton, Button, Chip, EmptyState, PageTitle, Rail, SkeletonList } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

export default function HighlightsPage() {
  const t = useT();
  const num = useNum();
  const { highlights, ready } = useHighlights();
  const [open, setOpen] = useState(false);
  const [book, setBook] = useState<string | null>(null);
  const mine = [...highlights].sort((a, b) => b.created - a.created);
  const books = [...new Set(mine.map((h) => h.bookId))];
  const shown = book ? mine.filter((h) => h.bookId === book) : mine;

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
      ) : mine.length === 0 ? (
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
          {books.length > 1 && (
            <Rail as="div" role="group" label={t("Filter by book", "বই অনুযায়ী")} className="mb-4 gap-2 pb-1">
              <Chip active={!book} onClick={() => setBook(null)}>
                {t("All", "সব")} {num(mine.length)}
              </Chip>
              {books.map((id) => (
                <Chip key={id} active={book === id} onClick={() => setBook(id)}>
                  <span className="max-w-40 truncate font-serif">{getBook(id)?.title ?? id}</span>
                </Chip>
              ))}
            </Rail>
          )}
          <ul className="flex flex-col gap-4">
            {shown.map((h) => (
              <li key={h.id}>
                <HighlightCard h={h} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Sheet open={open} onClose={() => setOpen(false)} title={t("New highlight", "নতুন হাইলাইট")}>
        {open && <HighlightForm onDone={() => setOpen(false)} />}
      </Sheet>
    </>
  );
}
