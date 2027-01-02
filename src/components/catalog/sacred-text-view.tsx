"use client";

import { useMemo } from "react";
import { BookActions } from "@/components/book-actions";
import { CoverButton } from "@/components/catalog/cover-button";
import { useT } from "@/components/i18n";
import { BackButton } from "@/components/ui";
import { capsOf } from "@/lib/book-types";
import { bookFromWork } from "@/lib/catalog-book";
import type { Work } from "@/server/catalog/db";

/** The page of a sacred text (lib/sacred-texts.json): its name, our cover, whom the tradition names for it, a short About and the reader's own private log. Nothing about a printing. */
export function SacredTextView({ work }: { work: Work }) {
  const t = useT();
  const book = useMemo(() => bookFromWork(work), [work]);
  const { about, credit } = work.sacred ?? {};
  const title = t(work.title_rom ?? work.title, work.title);
  const name = credit && t(credit.en, credit.bn);
  return (
    <>
      <span data-no-ads hidden />
      <BackButton href="/sacred-texts" />
      <header className="flex flex-col items-center gap-3 pb-6 text-center">
        <CoverButton name={title} size="lg" cover={{ id: work.id, title, author: "", url: book.coverUrl }} />
        <h1 className="font-serif text-3xl leading-tight">{title}</h1>
        {name && <p className="font-medium text-forest">{credit?.role === "compiler" ? t(`Compiled by ${name}`, `সংকলন: ${name}`) : name}</p>}
      </header>
      <BookActions book={book} caps={capsOf(work.type)} />
      {about && (
        <section aria-labelledby="m-about" className="mt-8">
          <h2 id="m-about" className="mb-2 font-display text-lg font-bold tracking-tight">
            {t("About", "পরিচিতি")}
          </h2>
          <p className="leading-relaxed text-ink">{t(about.en, about.bn)}</p>
        </section>
      )}
    </>
  );
}
