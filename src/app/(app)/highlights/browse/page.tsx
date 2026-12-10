"use client";

// Browse readers' highlights (D-027): public highlights by everyone or by people I follow,
// newest first or grouped by book, optionally one book (?book=). Private highlights never show
// here; a private account's only to approved followers. Filters live in the URL
// (?tab=&sort=&book=) so a filtered list can be shared and Back returns to it.

import { Highlighter } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { buttonClass } from "@/components/button-class";
import { BookFilter, ByBook, useQueryState } from "@/components/highlights/highlight-lists";
import { HighlightBookPicker, HighlightCard } from "@/components/highlights/highlight-ui";
import { isPublic, useVisibleHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { useSocial } from "@/components/social/social-store";
import { BackButton, Button, Chip, EmptyState, PageTitle, Tabs } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

type Tab = "everyone" | "following";
type Sort = "recent" | "book";
const PAGE = 10;

export default function BrowseHighlightsPage() {
  return (
    <Suspense>
      <BrowseHighlights />
    </Suspense>
  );
}

function BrowseHighlights() {
  const t = useT();
  const num = useNum();
  const q = useQueryState();
  const { stateOf } = useSocial();
  const { mine, others } = useVisibleHighlights();
  const [picker, setPicker] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const tab: Tab = q.get("tab") === "following" ? "following" : "everyone";
  const sort: Sort = q.get("sort") === "book" ? "book" : "recent";
  const bookId = q.get("book");
  const book = bookId ? getBook(bookId) : undefined;

  const pool = (tab === "everyone" ? [...others, ...mine] : others.filter((h) => stateOf(h.handle) === "following")).filter(isPublic);
  const counts = new Map<string, number>();
  for (const h of pool) counts.set(h.bookId, (counts.get(h.bookId) ?? 0) + 1);
  const list = pool.filter((h) => !bookId || h.bookId === bookId).sort((a, b) => b.created - a.created);
  const page = list.slice(0, shown);

  return (
    <>
      <BackButton />
      <PageTitle
        action={
          <Link href="/highlights" className={buttonClass("outline", "sm", "min-h-10")}>
            <Highlighter size={16} aria-hidden /> {t("Mine", "আমার")}
          </Link>
        }
      >
        {t("Readers' highlights", "পাঠকদের হাইলাইট")}
      </PageTitle>

      <Tabs
        label={t("Whose highlights", "কার হাইলাইট")}
        value={tab}
        onChange={(v) => {
          setShown(PAGE);
          q.set({ tab: v === "everyone" ? null : v });
        }}
        tabs={[
          { id: "everyone", label: t("Everyone", "সবাই") },
          { id: "following", label: t("Following", "যাঁদের ফলো করি") },
        ]}
      />

      <div className="my-4 flex flex-wrap items-center gap-2">
        <div role="group" aria-label={t("Sort", "সাজান")} className="flex gap-2">
          <Chip active={sort === "recent"} onClick={() => q.set({ sort: null })}>
            {t("Recent", "সাম্প্রতিক")}
          </Chip>
          <Chip active={sort === "book"} onClick={() => q.set({ sort: "book" })}>
            {t("By book", "বই অনুযায়ী")}
          </Chip>
        </div>
        <BookFilter book={book?.title} onOpen={() => setPicker(true)} onClear={() => q.set({ book: null })} />
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={Highlighter}
          title={tab === "following" ? t("No highlights from people you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো হাইলাইট এখনো নেই") : t("No highlights yet", "এখনো কোনো হাইলাইট নেই")}
          action={
            tab === "following" ? (
              <Link href="/community" className={buttonClass("secondary", "sm")}>
                {t("Find readers", "পাঠক খুঁজুন")}
              </Link>
            ) : undefined
          }
        />
      ) : sort === "book" && !bookId ? (
        <ByBook list={page} counts={counts} />
      ) : (
        <ul className="flex flex-col gap-4">
          {page.map((h) => (
            <li key={h.id}>
              <HighlightCard h={h} showBook={!bookId} />
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <Button variant="outline" className="mx-auto mt-5 flex" onClick={() => setShown((n) => n + PAGE)}>
          {t("Show more", "আরও দেখুন")} · {num(list.length - shown)}
        </Button>
      )}

      <HighlightBookPicker
        open={picker}
        onClose={() => setPicker(false)}
        counts={counts}
        title={t("Highlights of a book", "একটি বইয়ের হাইলাইট")}
        onPick={(id) => {
          setShown(PAGE);
          q.set({ book: id });
        }}
      />
    </>
  );
}

