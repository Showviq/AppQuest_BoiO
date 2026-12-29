"use client";

// /genre (all genres) and /genre/<slug> (D-028).

import { PersonName } from "@/components/names";
import { BookOpen, ChevronRight, GraduationCap, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTransition } from "react";
import { GenreIcon, GenreTile, SubGenreChips } from "@/components/catalog/genre-ui";
import { ListFilters } from "@/components/catalog/list-filters";
import { SkeletonWorkRows, WorkTile } from "@/components/catalog/parts";
import { OtherTypes, WorkList } from "@/components/catalog/work-list";
import { RailHead } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { Avatar, BackButton, PageTitle, Rail } from "@/components/ui";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import { GENRES, getGenre, subGenres, topGenres } from "@/lib/genres";
import { authorHref } from "@/lib/links";
import { groupNum } from "@/lib/dates";
import type { Rail as CatalogRail, TopAuthor, WorkPage } from "@/server/catalog/db";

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
  authors: TopAuthor[];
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

  // The genre is the page: the URL keeps only sort, language and period.
  const hrefOf = (f: CatalogFilters, page: number) => pageHref(path, filterQuery({ sort: f.sort, lang: f.lang, period: f.period }), page, "#all");
  const nav = (next: CatalogFilters) => start(() => router.push(hrefOf(next, 1), { scroll: false }));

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

      {sacred && <OtherPage href="/sacred-texts" icon={BookOpen} title={t("Sacred texts", "ধর্মগ্রন্থ")} />}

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
          <RailHead id="h-g-authors" title={t(`Top authors in ${g.en}`, `${g.bn}: শীর্ষ লেখক`)} />
          <Rail className="gap-4 pb-2 pt-1">
            {authors.map((a) => (
              <li key={a.id} className="w-20 shrink-0">
                <Link href={authorHref(a.slug ?? a.id)} className="group flex flex-col items-center gap-1.5 text-center">
                  <Avatar name={a.alt ?? a.name} size="lg" photo={a.photo} />
                  <span className="line-clamp-2 text-xs leading-tight group-hover:text-forest"><PersonName p={a} /></span>
                  <span className="text-2xs tabular-nums text-ink-soft">
                    {num(a.works)} {t("books", "বই")}
                  </span>
                </Link>
              </li>
            ))}
          </Rail>
        </section>
      )}

      <section id="all" aria-labelledby="h-g-all" className="mt-10 scroll-mt-20">
        <h2 id="h-g-all" className="font-display text-xl font-extrabold tracking-tight">
          {t(`All ${g.en.toLowerCase()} books`, `সব ${g.bn}`)}
        </h2>
        <ListFilters
          filters={filters}
          set={(patch) => nav({ ...filters, ...patch })}
          clear={() => nav({})}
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
              <WorkList list={list} href={(n) => hrefOf(filters, n)} />
              <OtherTypes list={consult} filters={{ genre: [slug], type: "consult" }} title={t("Study & reference", "পড়াশোনা ও রেফারেন্স")} />
            </>
          )}
        </div>
      </section>
    </>
  );
}
