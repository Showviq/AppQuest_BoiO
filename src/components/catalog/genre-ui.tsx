"use client";

// Boi-O genres (D-028) in the UI: tiles (Discover, /genre), chips under a book's title, the
// "+N" sheet. Vocabulary and rules: lib/genres.ts.

import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { type Genre, genreHref, genreOfWord, getGenre, subGenres } from "@/lib/genres";
import { useTerm } from "@/lib/i18n-terms";
import { groupNum } from "@/lib/dates";

/** Soft tinted background + accent colour for a genre. */
export const genreTint = (g: Pick<Genre, "tint">) => ({ background: `color-mix(in srgb, ${g.tint} 14%, transparent)`, color: g.tint });

export function GenreIcon({ g, size = 18, className = "" }: { g: Pick<Genre, "icon" | "tint">; size?: number; className?: string }) {
  const Icon = g.icon;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-xl ${className}`} style={genreTint(g)}>
      <Icon size={size} strokeWidth={1.9} />
    </span>
  );
}

/** A genre tile: icon, name, book count. `row` lays it out sideways (lists, sheets). */
export function GenreTile({ g, count, row = false }: { g: Genre; count?: number; row?: boolean }) {
  const t = useT();
  const num = useNum();
  return (
    <Link
      href={genreHref(g.slug)}
      className={`group flex h-full gap-2 rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2 ${
        row ? "min-h-16 items-center gap-3" : "min-h-24 flex-col"
      }`}
    >
      <GenreIcon g={g} className="size-10" size={20} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 block text-sm font-semibold leading-tight group-hover:text-forest">{t(g.en, g.bn)}</span>
        {count !== undefined && count > 0 && (
          <span className="mt-0.5 block text-2xs tabular-nums text-ink-soft">
            {num(groupNum(count))} {t("books", "বই")}
          </span>
        )}
      </span>
    </Link>
  );
}

/** A grid of genre tiles. With `limit`: 2 rows (6 on phones, `limit` from sm), then "All genres". */
export function GenreGrid({ genres, counts = {}, limit }: { genres: Genre[]; counts?: Record<string, number>; limit?: number }) {
  const t = useT();
  const shown = limit ? genres.slice(0, limit) : genres;
  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {shown.map((g, i) => (
          <li key={g.slug} className={limit && i >= 6 ? "hidden sm:block" : undefined}>
            <GenreTile g={g} count={counts[g.slug]} />
          </li>
        ))}
      </ul>
      {limit && genres.length > limit && (
        <Link
          href="/genre"
          className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-forest underline-offset-4 hover:underline"
        >
          {t("All genres", "সব ধরন")} <ChevronRight size={16} aria-hidden />
        </Link>
      )}
    </>
  );
}

const chip =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface pl-1.5 pr-3 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

export function GenreChip({ g }: { g: Genre }) {
  const t = useT();
  const Icon = g.icon;
  return (
    <Link href={genreHref(g.slug)} className={chip}>
      <span aria-hidden className="grid size-5 place-items-center rounded-full" style={genreTint(g)}>
        <Icon size={12} strokeWidth={2} />
      </span>
      {t(g.en, g.bn)}
    </Link>
  );
}

/** Under a book's title: the top 3 genres, then "+N" opening a sheet with the rest. */
export function GenreChips({ genres, max = 3, className = "" }: { genres: Genre[]; max?: number; className?: string }) {
  const t = useT();
  const num = useNum();
  const [open, setOpen] = useState(false);
  if (genres.length === 0) return null;
  const more = genres.length - max;
  return (
    <>
      <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label={t("Genres", "ধরন")}>
        {genres.slice(0, max).map((g) => (
          <li key={g.slug}>
            <GenreChip g={g} />
          </li>
        ))}
        {more > 0 && (
          <li>
            <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={`${chip} pl-2.5`}>
              <Plus size={12} aria-hidden />
              {num(more)}
              <span className="sr-only">{t(" more genres", "টি আরও ধরন")}</span>
            </button>
          </li>
        )}
      </ul>
      {more > 0 && (
        <Sheet open={open} onClose={() => setOpen(false)} title={t("Genres", "ধরন")}>
          <ul className="flex flex-col gap-2">
            {genres.map((g) => (
              <li key={g.slug}>
                <GenreTile g={g} row />
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

/** Sub-genre chips on a genre page (and the parent, from a sub-genre). */
export function SubGenreChips({ slug }: { slug: string }) {
  const g = getGenre(slug);
  if (!g) return null;
  const parent = g.parent ? getGenre(g.parent) : undefined;
  const subs = subGenres(slug);
  const list = [...(parent ? [parent] : []), ...subs];
  if (list.length === 0) return null;
  return (
    <ul className="mt-3 flex flex-wrap gap-1.5">
      {list.map((x) => (
        <li key={x.slug}>
          <GenreChip g={x} />
        </li>
      ))}
    </ul>
  );
}

/** A stored genre (slug, or an older free word such as a group's "Mystery") → its name. */
export function useGenreName() {
  const t = useT();
  const term = useTerm();
  return (w: string) => {
    const g = genreOfWord(w);
    return g ? t(g.en, g.bn) : term(w);
  };
}
