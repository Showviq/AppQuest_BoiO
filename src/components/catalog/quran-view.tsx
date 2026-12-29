"use client";

import { useMemo } from "react";
import { BookActions } from "@/components/book-actions";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useT } from "@/components/i18n";
import { BackButton, Badge } from "@/components/ui";
import { capsOf, typeLabel } from "@/lib/book-types";
import { bookFromWork } from "@/lib/catalog-book";
import type { Work } from "@/server/catalog/db";

/** The Quran's page (D-121): its name, our cover and the reader's own private log. Nothing about a printing. */
export function QuranView({ work }: { work: Work }) {
  const t = useT();
  const book = useMemo(() => bookFromWork(work), [work]);
  const label = typeLabel(work.type);
  return (
    <>
      <span data-no-ads hidden />
      <BackButton href="/sacred-texts" />
      <header className="flex flex-col items-center gap-3 pb-6 text-center">
        <CatalogCover id={work.id} title={work.title} author="" url={book.coverUrl} size="lg" />
        <h1 className="font-serif text-3xl leading-tight">{work.title}</h1>
        {label && <Badge>{t(label.en, label.bn)}</Badge>}
      </header>
      <BookActions book={book} caps={capsOf(work.type)} copies={false} />
    </>
  );
}
