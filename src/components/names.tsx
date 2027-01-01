"use client";

import { useMemo } from "react";
import { useLang, useT } from "@/components/i18n";
import { nameIn, namesIn, personNames } from "@/lib/names";
import { isSacredCover } from "@/lib/sacred";

/** A book (author, authorAlt) or a search hit (authors, authors_en). */
type Credited = { author?: string | null; authorAlt?: string | null; authors?: string | null; authors_en?: string | null; maker?: Maker | null };
/** A book (titleAlt, coverUrl) or a search hit (title_rom, cover_url). */
type Titled = { title: string; titleAlt?: string | null; coverUrl?: string | null; title_rom?: string | null; cover_url?: string | null };
/** Who made a book that has no author. */
type Maker = { role: "editor" | "compiler" | "translator" | "author"; name: string; alt?: string | null };

/** Writers' names in the reader's language (D-118): the one place that decides, besides lib/names.ts. */
export function useNames() {
  const { lang } = useLang();
  return useMemo(
    () => ({
      name: (x: { name: string; alt?: string | null }) => nameIn(lang, x.name, x.alt),
      pair: (x: { name: string; alt?: string | null }) => namesIn(lang, x.name, x.alt),
      person: (p: Parameters<typeof personNames>[1]) => personNames(lang, p),
      by: (b: Credited | null | undefined) => (b ? nameIn(lang, b.author ?? b.authors, b.authorAlt ?? b.authors_en) : ""),
      /** One title in both languages (D-118), but a sacred text has its name in each: only they carry our covers. */
      title: (b: Titled) => (lang === "en" && isSacredCover(b.coverUrl ?? b.cover_url) && (b.titleAlt ?? b.title_rom)) || b.title,
    }),
    [lang],
  );
}

/**
 * The writers of a book, as text; without one, its editor or translator with the role (docs/catalog/people.md "Who made
 * it"). Nobody named: nothing. We say "unknown" only where a source does.
 */
export function By({ b }: { b: Credited | null | undefined }) {
  const t = useT();
  const names = useNames();
  const text = names.by(b);
  if (text || !b?.maker) return <>{text}</>;
  const name = names.name(b.maker);
  const line = {
    editor: t(`Edited by ${name}`, `সম্পাদনা: ${name}`),
    author: name, // of a sacred text: named, with no page of their own
    compiler: t(`Compiled by ${name}`, `সংকলন: ${name}`),
    translator: t(`Translated by ${name}`, `অনুবাদ: ${name}`),
  };
  return <>{line[b.maker.role]}</>;
}

/** A book's title. */
export function Title({ b }: { b: Titled }) {
  return <>{useNames().title(b)}</>;
}

/** One writer's name. */
export function PersonName({ p }: { p: { name: string; alt?: string | null } }) {
  return <>{useNames().name(p)}</>;
}
