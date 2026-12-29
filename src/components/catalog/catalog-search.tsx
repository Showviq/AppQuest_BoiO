"use client";

import { DatabaseZap, SearchX } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BundleNotice, SeriesSection, SkeletonWorkRows } from "@/components/catalog/parts";
import { EntityRow } from "@/components/catalog/entity-directory";
import { CatalogSearchBox } from "@/components/catalog/search-box";
import { OtherTypes, WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Button, EmptyState, PageTitle } from "@/components/ui";
import { ListFilters } from "@/components/catalog/list-filters";
import { GenreChip } from "@/components/catalog/genre-ui";
import { getGenre, topGenres } from "@/lib/genres";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import type { PieceHit, SeriesHit, WorkPage } from "@/server/catalog/db";
import { PieceHitRow } from "@/components/catalog/piece-ui";
import type { EntityHit } from "@/server/catalog/entities";
import Link from "next/link";
import { groupNum } from "@/lib/dates";

/** /browse: the full book list. Search, filters and page in the URL. */
export function CatalogSearch({
  filters,
  list,
  stats,
  series = [],
  people = [],
  publishers = [],
  pieces = [],
  documents,
  offline = false,
}: {
  filters: CatalogFilters;
  /** The books; `bundle` when the query is the ISBN of a store bundle (no book page). */
  list: WorkPage;
  stats: { works: number; editions: number; people: number } | null;
  /** Series matching the query: strong ones above the books, weaker ones below. */
  series?: SeriesHit[];
  /** Authors and publishers matching the query (grouped above the books). */
  people?: EntityHit[];
  publishers?: EntityHit[];
  /** Poems, stories and essays whose title matches (catalog.piece). */
  pieces?: PieceHit[];
  /** Study books, reports and magazine issues that match. */
  documents?: WorkPage;
  offline?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [pending, start] = useTransition();
  const { hits, bundle } = list;
  const fmt = (n: number) => num(groupNum(n));

  const nav = (next: CatalogFilters) => start(() => router.push(pageHref("/browse", filterQuery(next), 1), { scroll: false }));
  const set = (patch: Partial<CatalogFilters>) => nav({ ...filters, ...patch });
  const narrowed = Boolean(filters.lang || filters.subject || filters.genre?.length || filters.period);
  // Empty result with genres picked: suggest the broader genres (parents), else the big ones.
  const broader = [
    ...new Set((filters.genre ?? []).map((s) => getGenre(s)?.parent).filter((s): s is string => Boolean(s))),
  ].flatMap((s) => (getGenre(s) ? [getGenre(s)!] : []));
  const suggest = broader.length ? broader : topGenres.slice(0, 4);
  const strongSeries = series.filter((x) => x.strong);
  const weakSeries = series.filter((x) => !x.strong);

  return (
    <>
      <BackButton href="/discover" />
      <PageTitle
        subtitle={
          stats
            ? t(
                `${fmt(stats.works)} books · ${fmt(stats.editions)} editions · ${fmt(stats.people)} writers`,
                `${fmt(stats.works)} বই · ${fmt(stats.editions)} সংস্করণ · ${fmt(stats.people)} লেখক`,
              )
            : undefined
        }
      >
        {t("Books", "বই")}
      </PageTitle>

      <CatalogSearchBox defaultValue={filters.q ?? ""} onSearch={(q) => set({ q: q || undefined, sort: undefined })} />

      {offline ? (
        <div className="mt-6">
          <EmptyState
            icon={DatabaseZap}
            title={t("Books are unavailable right now", "বইয়ের তালিকা এখন পাওয়া যাচ্ছে না")}
            body={t("Please try again in a few minutes.", "কয়েক মিনিট পরে আবার চেষ্টা করুন।")}
            action={
              <Button size="sm" variant="outline" onClick={() => start(() => router.refresh())}>
                {t("Try again", "আবার চেষ্টা করুন")}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <ListFilters filters={filters} set={set} clear={() => nav({ q: filters.q })} total={narrowed || filters.sort === "newest" ? list.total : undefined} />

          <div className="mt-3" aria-busy={pending}>
            {!pending && <SeriesSection list={strongSeries} className="mb-6" />}
            {!pending && filters.q && (people.length > 0 || publishers.length > 0 || pieces.length > 0) && (
              <div className="mb-6 grid gap-4 sm:grid-cols-2">
                {([
                  ["person", people, t("Authors", "লেখক"), "/authors"],
                  ["publisher", publishers, t("Publishers", "প্রকাশক"), "/publishers"],
                ] as const).map(([kind, list, label, href]) =>
                  list.length === 0 ? null : (
                    <section key={kind} aria-label={label}>
                      <h2 className="mb-1 flex items-baseline justify-between font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
                        {label}
                        <Link href={`${href}?q=${encodeURIComponent(filters.q ?? "")}`} className="text-xs font-medium normal-case tracking-normal text-forest hover:underline">
                          {t("See all", "সব দেখুন")}
                        </Link>
                      </h2>
                      <ul className="divide-y divide-line">
                        {list.map((h) => (
                          <li key={h.id}>
                            <EntityRow kind={kind} h={h} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  ),
                )}
                {pieces.length > 0 && (
                  <section aria-label={t("Poems and stories", "কবিতা ও গল্প")}>
                    <h2 className="mb-1 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
                      {t("Poems and stories", "কবিতা ও গল্প")}
                    </h2>
                    <ul className="divide-y divide-line">
                      {pieces.map((p) => (
                        <PieceHitRow key={p.id} p={p} />
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
            {!pending && filters.q && hits.length > 0 && (people.length > 0 || publishers.length > 0 || pieces.length > 0) && (
              <h2 className="mb-1 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">{t("Books", "বই")}</h2>
            )}
            {!pending && bundle && <BundleNotice bundle={bundle} />}
            {pending ? (
              <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
                <SkeletonWorkRows />
              </div>
            ) : (
              <WorkList
                list={list}
                second={Boolean(filters.q)}
                href={(n) => pageHref("/browse", filterQuery(filters), n)}
                empty={
                  series.length || bundle || people.length || publishers.length || pieces.length || documents?.hits.length ? (
                    <></>
                  ) : (
                    <EmptyState
                      icon={SearchX}
                      title={filters.q ? t(`Nothing matches “${filters.q}”`, `“${filters.q}” মেলেনি`) : t("No books here yet", "এখানে এখনো বই নেই")}
                      body={filters.q ? t("Try fewer words, Banglish, or the ISBN.", "কম শব্দে, বাংলিশে বা ISBN দিয়ে চেষ্টা করুন।") : undefined}
                      action={
                        narrowed ? (
                          <div className="flex flex-col items-center gap-3">
                            <Button size="sm" variant="outline" onClick={() => nav({ q: filters.q })}>
                              {t("Clear filters", "ফিল্টার মুছুন")}
                            </Button>
                            {filters.genre?.length ? (
                              <div className="flex flex-col items-center gap-2">
                                <p className="text-xs text-ink-soft">{t("Try a broader genre", "বড় কোনো ধরন দেখুন")}</p>
                                <ul className="flex flex-wrap justify-center gap-1.5">
                                  {suggest.map((g) => (
                                    <li key={g.slug}>
                                      <GenreChip g={g} />
                                    </li>
                                  ))}
                                </ul>
                              </div>
                            ) : null}
                          </div>
                        ) : undefined
                      }
                    />
                  )
                }
              />
            )}
            {!pending && <SeriesSection list={weakSeries} className="mt-8" />}
            {!pending && (
              <OtherTypes
                list={documents}
                filters={{ ...filters, type: "documents" }}
                title={t("Study & reference documents", "পড়াশোনা ও দলিল")}
                open={!hits.length && !series.length}
              />
            )}
          </div>
        </>
      )}
    </>
  );
}
