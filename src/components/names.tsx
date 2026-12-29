"use client";

import { useMemo } from "react";
import { useLang, useT } from "@/components/i18n";
import { nameIn, namesIn, personNames } from "@/lib/names";

/** A book (author, authorAlt) or a search hit (authors, authors_en). */
type Credited = { author?: string | null; authorAlt?: string | null; authors?: string | null; authors_en?: string | null; maker?: Maker | null };
/** Who made a book that has no author. */
type Maker = { role: "editor" | "compiler" | "translator"; name: string; alt?: string | null };

/** Writers' names in the reader's language (D-118): the one place that decides, besides lib/names.ts. */
export function useNames() {
  const { lang } = useLang();
  return useMemo(
    () => ({
      name: (x: { name: string; alt?: string | null }) => nameIn(lang, x.name, x.alt),
      pair: (x: { name: string; alt?: string | null }) => namesIn(lang, x.name, x.alt),
      person: (p: Parameters<typeof personNames>[1]) => personNames(lang, p),
      by: (b: Credited | null | undefined) => (b ? nameIn(lang, b.author ?? b.authors, b.authorAlt ?? b.authors_en) : ""),
    }),
    [lang],
  );
}

/**
 * The writers of a book, as text; without one, its editor or translator with the role (catalog/RULES.md "Who made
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
    compiler: t(`Compiled by ${name}`, `সংকলন: ${name}`),
    translator: t(`Translated by ${name}`, `অনুবাদ: ${name}`),
  };
  return <>{line[b.maker.role]}</>;
}

/** One writer's name. */
export function PersonName({ p }: { p: { name: string; alt?: string | null } }) {
  return <>{useNames().name(p)}</>;
}
