"use client";

// Authors sorted by what they write (D-124): the /authors page's rows, and the rail on Discover.

import { ChevronDown } from "lucide-react";
import Link from "@/components/link";
import { useState } from "react";
import { GenreIcon } from "@/components/catalog/genre-ui";
import { useNum, useT } from "@/components/i18n";
import { PersonName } from "@/components/names";
import { Avatar, Button, Chip, Rail } from "@/components/ui";
import { groupNum } from "@/lib/dates";
import { getGenre } from "@/lib/genres";
import { authorHref } from "@/lib/links";
import type { EntityHit, GenreAuthors } from "@/server/catalog/entities";

export const genreAuthorsHref = (slug: string) => `/authors?genre=${slug}`;

/** Portrait, name and how many books, for rails. */
export function AuthorTile({ a }: { a: EntityHit }) {
  const t = useT();
  const num = useNum();
  return (
    <Link href={authorHref(a.slug ?? a.id)} className="group flex w-20 flex-col items-center gap-1.5 text-center">
      <Avatar name={a.alt ?? a.name} size="lg" photo={a.photo} />
      <span className="line-clamp-2 text-xs leading-tight group-hover:text-forest">
        <PersonName p={a} />
      </span>
      <span className="text-2xs tabular-nums text-ink-soft">
        {num(groupNum(a.works))} {t("books", "বই")}
      </span>
    </Link>
  );
}

export function AuthorRail({ authors, label }: { authors: EntityHit[]; label?: string }) {
  return (
    <Rail className="gap-4 pb-2 pt-1" label={label}>
      {authors.map((a) => (
        <li key={a.id} className="shrink-0">
          <AuthorTile a={a} />
        </li>
      ))}
    </Rail>
  );
}

const FIRST = 8;

/** One row of authors a genre; the first few, then the rest on request. */
export function AuthorRows({ rows }: { rows: GenreAuthors[] }) {
  const t = useT();
  const num = useNum();
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, FIRST);
  return (
    <>
      {shown.map(({ genre, authors }) => {
        const g = getGenre(genre)!;
        const name = t(g.en, g.bn);
        return (
          <section key={genre} aria-labelledby={`h-a-${genre}`} className="mt-7">
            <div className="mb-3 flex items-center justify-between gap-3">
              <Link href={genreAuthorsHref(genre)} className="group flex min-w-0 items-center gap-2.5">
                <GenreIcon g={g} className="size-9" />
                <h2 id={`h-a-${genre}`} className="truncate font-display text-xl font-extrabold tracking-tight underline-offset-4 group-hover:underline">
                  {name}
                </h2>
              </Link>
              <Link href={genreAuthorsHref(genre)} aria-label={t(`All ${g.en} authors`, `${g.bn}: সব লেখক`)} className="shrink-0 py-2 text-sm font-semibold text-forest underline-offset-4 hover:underline">
                {t("See all", "সব দেখুন")}
              </Link>
            </div>
            <AuthorRail authors={authors} label={name} />
          </section>
        );
      })}
      {!all && rows.length > FIRST && (
        <Button variant="outline" className="mt-8 w-full" onClick={() => setAll(true)}>
          {t(`${num(rows.length - FIRST)} more genres`, `আরও ${num(rows.length - FIRST)}টি ধরন`)} <ChevronDown size={16} aria-hidden />
        </Button>
      )}
    </>
  );
}

/** Discover's authors: one rail, the genre chosen above it. */
export function AuthorsPick({ rows }: { rows: GenreAuthors[] }) {
  const t = useT();
  const [at, setAt] = useState(rows[0]?.genre);
  const row = rows.find((r) => r.genre === at) ?? rows[0];
  if (!row) return null;
  return (
    <>
      <Rail as="div" role="group" label={t("Genre", "ধরন")} className="mb-3 gap-2 pb-1">
        {rows.map(({ genre }) => {
          const g = getGenre(genre)!;
          return (
            <Chip key={genre} active={genre === row.genre} onClick={() => setAt(genre)}>
              {t(g.en, g.bn)}
            </Chip>
          );
        })}
      </Rail>
      <AuthorRail key={row.genre} authors={row.authors} />
    </>
  );
}
