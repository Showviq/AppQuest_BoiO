"use client";

import { BookHeart, Feather, Library, ScanBarcode, Store } from "lucide-react";
import Link from "next/link";
import { AuthorsPick } from "@/components/catalog/authors-by-genre";
import { GenreGrid } from "@/components/catalog/genre-ui";
import { SeriesTile, WorkTile } from "@/components/catalog/parts";
import { CatalogSearchBox } from "@/components/catalog/search-box";
import { type CountedTopic, TopicRail } from "@/components/catalog/topic-chips";
import { RailHead } from "@/components/home/parts";
import { ShelfRail } from "@/components/shelf/shelf-rail";
import { useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { PageTitle, Rail } from "@/components/ui";
import type { Rail as CatalogRail, SeriesHit } from "@/server/catalog/db";
import type { GenreAuthors } from "@/server/catalog/entities";
import { topGenres } from "@/lib/genres";

export function DiscoverView({ rails, counts = {}, loved = [], authors = [], topics = [] }: { rails: CatalogRail[]; counts?: Record<string, number>; loved?: SeriesHit[]; authors?: GenreAuthors[]; topics?: CountedTopic[] }) {
  const t = useT();
  const bookRail = (r: CatalogRail) => (
    <section key={r.id} aria-labelledby={`h-d-${r.id}`} className="mt-10">
      <RailHead id={`h-d-${r.id}`} title={t(...r.title)} href={r.href} more={t("See all", "সব দেখুন")} />
      <Rail className="gap-4 pb-2 pt-1">
        {r.hits.map((h) => (
          <li key={h.work_id}>
            <WorkTile h={h} />
          </li>
        ))}
      </Rail>
    </section>
  );
  // Order (D-124, D-125): search → genres → topics → rails (Popular, New, Classics, genres) → shelves → authors by genre.
  // Genres with the most books first; empty ones (catalog offline) keep the list order.
  const genres = [...topGenres].sort((a, b) => (counts[b.slug] ?? 0) - (counts[a.slug] ?? 0));

  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute -top-4 right-0 size-40 overflow-hidden">
        <Lotus className="absolute -right-16 -top-16 size-56 text-forest opacity-10" />
      </div>

      <PageTitle
        action={
          <Link
            href="/scan"
            aria-label={t("Scan ISBN", "ISBN স্ক্যান")}
            title={t("Scan ISBN", "ISBN স্ক্যান")}
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <ScanBarcode size={22} aria-hidden />
          </Link>
        }
      >
        {t("Discover", "আবিষ্কার")}
      </PageTitle>

      <CatalogSearchBox large />

      <div className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {[
          { href: "/browse", label: t("All books", "সব বই"), icon: Library },
          { href: "/authors", label: t("Authors", "লেখক"), icon: Feather },
          { href: "/shelves/explore", label: t("Shelves", "শেলফ"), icon: BookHeart },
          { href: "/publishers", label: t("Publishers", "প্রকাশক"), icon: Store },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-full border border-line bg-surface px-2 text-sm font-medium shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <Icon size={16} className="shrink-0 text-forest" aria-hidden /> <span className="truncate">{label}</span>
          </Link>
        ))}
      </div>

      <section aria-labelledby="h-d-genres" className="mt-8">
        <RailHead id="h-d-genres" title={t("Browse by genre", "ধরন অনুযায়ী")} />
        <GenreGrid genres={genres} counts={counts} limit={8} />
      </section>

      <TopicRail topics={topics} warCount={counts["liberation-war"]} />

      {rails.map(bookRail)}

      {loved.length > 0 && (
        <section aria-labelledby="h-d-series" className="mt-10">
          <RailHead id="h-d-series" title={t("Loved series", "প্রিয় সিরিজ")} />
          <Rail className="gap-4 pb-2 pt-1">
            {loved.map((s) => (
              <li key={s.id} className="w-28 shrink-0">
                <SeriesTile s={s} />
              </li>
            ))}
          </Rail>
        </section>
      )}

      <ShelfRail url="/api/popular?kinds=shelves" id="h-d-shelves" title={t("Popular shelves", "জনপ্রিয় শেলফ")} href="/shelves/explore" className="mt-10" />

      {authors.length > 0 && (
        <section aria-labelledby="h-d-authors" className="mt-10">
          <RailHead id="h-d-authors" title={t("Authors", "লেখক")} href="/authors" more={t("See all", "সব দেখুন")} />
          <AuthorsPick rows={authors} />
        </section>
      )}
    </div>
  );
}
