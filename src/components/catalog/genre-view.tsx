"use client";

// /genre (all genres) and /genre/<slug> (D-028).

import { BookOpen, ChevronRight, GraduationCap, type LucideIcon, SearchX } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { AuthorRail, genreAuthorsHref } from "@/components/catalog/authors-by-genre";
import { GenreIcon, GenreTile, SubGenreChips } from "@/components/catalog/genre-ui";
import { ListFilters } from "@/components/catalog/list-filters";
import { LiveSearch } from "@/components/catalog/live-search";
import { SkeletonWorkRows, WorkTile } from "@/components/catalog/parts";
import { OtherTypes, WorkList } from "@/components/catalog/work-list";
import { RailHead } from "@/components/home/parts";
import { ShelfRail } from "@/components/shelf/shelf-rail";
import { useNum, useT } from "@/components/i18n";
import { BackButton, EmptyState, PageTitle, Rail, buttonClass } from "@/components/ui";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import { GENRES, getGenre, subGenres, topGenres } from "@/lib/genres";
import { groupNum } from "@/lib/dates";
import type { Rail as CatalogRail, WorkPage } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";

/** `study`: how many study books we hold (they have a page of their own). */
export function GenreIndex({ counts, study = 0 }: { counts: Record<string, number>; study?: number }) {
  const t = useT();
  const num = useNum();
  return (
    <>
      <BackButton href="/discover" />
      <PageTitle>{t("Genres", "ধরন")}</PageTitle>
      <ul className="flex flex-col gap-3">
        {topGenres.map((g) => {
          const subs = subGenres(g.slug);
          return (
            <li key={g.slug}>
              <GenreTile g={g} count={counts[g.slug]} row />
              {subs.length > 0 && (
                <ul className="ml-6 mt-2 flex flex-col gap-2 border-l border-line pl-3">
                  {subs.map((s) => (
                    <li key={s.slug}>
                      <GenreTile g={s} count={counts[s.slug]} row />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
      {study > 0 && (
        <OtherPage href="/study" icon={GraduationCap} title={t("Study", "পড়াশোনা")} meta={t(`${num(groupNum(study))} books`, `${num(groupNum(study))}টি বই`)} />
      )}
      <p className="mt-6 text-xs text-ink-soft">
        {t(`${GENRES.length} genres. A book can be in several.`, `${num(GENRES.length)}টি ধরন। একটি বই একাধিক ধরনে থাকতে পারে।`)}
      </p>
    </>
  );
}

/** Books kept on a page outside the genres. */
function OtherPage({ href, icon: Icon, title, meta }: { href: string; icon: LucideIcon; title: string; meta?: string }) {
  return (
    <Link href={href} className="mt-6 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2">
      <Icon size={20} className="shrink-0 text-forest" aria-hidden />
      <span className="flex-1 text-sm font-semibold">{title}</span>
      {meta && <span className="text-xs tabular-nums text-ink-soft">{meta}</span>}
      <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-hidden />
    </Link>
  );
}

export function GenreView({
  slug,
  rails,
  authors,
  count,
  filters,
  list,
  consult,
  sacred,
}: {
  slug: string;
  rails: CatalogRail[];
  authors: EntityHit[];
  count?: number;
  filters: CatalogFilters;
  list: WorkPage;
  /** Its study books and reference works. */
  consult?: WorkPage;
  /** We hold sacred texts, and this genre is where people look for them. */
  sacred?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const g = getGenre(slug)!;
  const name = t(g.en, g.bn);

  // The genre is the page: the URL keeps only the search, sort, language and period.
  const hrefOf = (f: CatalogFilters, page: number) => pageHref(path, filterQuery({ q: f.q, sort: f.sort, lang: f.lang, period: f.period }), page, f.q ? "" : "#all");
  const nav = (next: CatalogFilters) => start(() => router.push(hrefOf(next, 1), { scroll: false }));
  // Typing replaces the address, so Back leaves the page instead of going through every letter.
  const search = (q: string) => start(() => router.replace(hrefOf({ ...filters, q: q || undefined, sort: filters.sort === "relevance" ? undefined : filters.sort }, 1), { scroll: false }));
  const q = filters.q;

  return (
    <>
      <BackButton />
      <header className="mb-6 flex items-start gap-4 pt-2">
        <GenreIcon g={g} className="size-16 rounded-2xl" size={30} />
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl leading-tight tracking-tight">{name}</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {t(...g.about)}
            {count ? ` · ${t(`${num(groupNum(count))} books`, `${num(groupNum(count))}টি বই`)}` : ""}
          </p>
          <SubGenreChips slug={slug} />
        </div>
      </header>

      <LiveSearch q={q ?? ""} onSearch={search} busy={pending} placeholder={t(`Search in ${g.en}`, `${g.bn}: খুঁজুন`)} label={t(`Search in ${g.en}`, `${g.bn}: খুঁজুন`)} />

      {sacred && !q && <OtherPage href="/sacred-texts" icon={BookOpen} title={t("Sacred texts", "ধর্মগ্রন্থ")} />}

      {rails.map((r) => (
        <section key={r.id} aria-labelledby={`h-g-${r.id}`} className="mt-8">
          <RailHead id={`h-g-${r.id}`} title={t(...r.title)} href={r.href} more={t("See all", "সব দেখুন")} />
          <Rail className="gap-4 pb-2 pt-1">
            {r.hits.map((h) => (
              <li key={h.work_id}>
                <WorkTile h={h} />
              </li>
            ))}
          </Rail>
        </section>
      ))}

      {authors.length > 0 && (
        <section aria-labelledby="h-g-authors" className="mt-8">
          <RailHead id="h-g-authors" title={t(`Top authors in ${g.en}`, `${g.bn}: শীর্ষ লেখক`)} href={genreAuthorsHref(slug)} more={t("See all", "সব দেখুন")} />
          <AuthorRail authors={authors} />
        </section>
      )}

      {rails.length > 0 && <ShelfRail url={`/api/shelves?genre=${slug}&limit=12`} id="h-g-shelves" title={t("Shelves", "শেলফ")} href={`/shelves/explore?genre=${slug}`} className="mt-8" />}

      <section id="all" aria-labelledby="h-g-all" className={`${q ? "mt-5" : "mt-10"} scroll-mt-20`}>
        <h2 id="h-g-all" className={q ? "sr-only" : "font-display text-xl font-extrabold tracking-tight"}>
          {t(`All ${g.en.toLowerCase()} books`, `সব ${g.bn}`)}
        </h2>
        <ListFilters
          filters={filters}
          set={(patch) => nav({ ...filters, ...patch })}
          clear={() => nav({ q })}
          total={list.total}
          genrePicker={false}
        />
        <div className="mt-3" aria-busy={pending}>
          {pending ? (
            <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
              <SkeletonWorkRows />
            </div>
          ) : (
            <>
              <WorkList
                list={list}
                second={!!q}
                href={(n) => hrefOf(filters, n)}
                empty={
                  q && (
                    <EmptyState
                      icon={SearchX}
                      title={t(`Not found in ${g.en}`, `${g.bn}: পাওয়া যায়নি`)}
                      action={
                        <Link href={`/browse?q=${encodeURIComponent(q)}`} className={buttonClass("secondary", "sm")}>
                          {t("Search all books", "সব বইয়ে খুঁজুন")}
                        </Link>
                      }
                    />
                  )
                }
              />
              <OtherTypes list={consult} filters={{ q, genre: [slug], type: "consult" }} title={t("Study & reference", "পড়াশোনা ও রেফারেন্স")} />
            </>
          )}
        </div>
      </section>
    </>
  );
}
