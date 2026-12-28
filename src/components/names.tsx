"use client";

import { useMemo } from "react";
import { useLang, useT } from "@/components/i18n";
import { nameIn, namesIn, personNames } from "@/lib/names";

/** A book (author, authorAlt) or a search hit (authors, authors_en). */
type Credited = { author?: string | null; authorAlt?: string | null; authors?: string | null; authors_en?: string | null };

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

/** The writers of a book, as text. */
export function By({ b, unknown = false }: { b: Credited | null | undefined; unknown?: boolean }) {
  const t = useT();
  const text = useNames().by(b);
  return <>{text || (unknown ? t("Unknown author", "লেখক অজানা") : "")}</>;
}

/** One writer's name. */
export function PersonName({ p }: { p: { name: string; alt?: string | null } }) {
  return <>{useNames().name(p)}</>;
}
