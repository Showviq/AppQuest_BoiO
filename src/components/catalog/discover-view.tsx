"use client";

import { Feather, Library, ScanBarcode, Store } from "lucide-react";
import Link from "next/link";
import { GenreGrid } from "@/components/catalog/genre-ui";
import { SeriesTile, WorkTile } from "@/components/catalog/parts";
import { CatalogSearchBox } from "@/components/catalog/search-box";
import { RailHead, ShelfTile } from "@/components/home/parts";
import { useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { Avatar, PageTitle, Rail } from "@/components/ui";
import { publicShelves, useReaders } from "@/components/social/readers-store";
import { popularAuthors } from "@/lib/search";
import type { Rail as CatalogRail, SeriesHit } from "@/server/catalog/db";
import { mockAuthorHref } from "@/lib/links";
import { MOCK_PEOPLE } from "@/lib/mock/catalog-map";
import { usePersonPhotos } from "@/components/catalog/person-photos";
import { topGenres } from "@/lib/genres";

export function DiscoverView({ rails, counts = {}, loved = [] }: { rails: CatalogRail[]; counts?: Record<string, number>; loved?: SeriesHit[] }) {
  const t = useT();
  useReaders();
  const shelves = [...publicShelves()].sort((a, b) => b.saves - a.saves);
  const authors = popularAuthors().slice(0, 10);
  const photos = usePersonPhotos(authors.map((a) => MOCK_PEOPLE[a.id]?.id ?? ""));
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
  // D-028 order: search → Browse by genre → rails (Popular, New, Classics, genres) → shelves → authors.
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

      <div className="mt-3 grid grid-cols-3 gap-2 text-sm">
        {[
          { href: "/browse", label: t("All books", "সব বই"), icon: Library },
          { href: "/authors", label: t("Authors", "লেখক"), icon: Feather },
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

      <section aria-labelledby="h-d-shelves" className="mt-10">
        <RailHead id="h-d-shelves" title={t("Popular shelves", "জনপ্রিয় শেলফ")} href="/search?type=shelf" />
        <Rail className="gap-3 pb-2 pt-1">
          {shelves.map((s) => (
            <li key={s.id} className="w-44 shrink-0">
              <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
            </li>
          ))}
        </Rail>
      </section>

      <section aria-labelledby="h-d-authors" className="mt-10">
        <RailHead id="h-d-authors" title={t("Authors", "লেখক")} href="/authors" />
        <Rail className="gap-4 pb-2 pt-1">
          {authors.map((a) => (
            <li key={a.id} className="w-20 shrink-0">
              <Link href={mockAuthorHref(a.id)} className="group flex flex-col items-center gap-1.5 text-center">
                <Avatar name={a.nameAlt} size="lg" photo={photos[MOCK_PEOPLE[a.id]?.id ?? ""]} />
                <span className="line-clamp-2 text-xs leading-tight group-hover:text-forest">{a.name}</span>
              </Link>
            </li>
          ))}
        </Rail>
      </section>
    </div>
  );
}
