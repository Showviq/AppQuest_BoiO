"use client";

import { DatabaseZap, SearchX, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { BundleNotice, SeriesSection, SkeletonWorkRows } from "@/components/catalog/parts";
import { EntityRow } from "@/components/catalog/entity-directory";
import { CatalogSearchBox } from "@/components/catalog/search-box";
import { WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { type CatalogFilters, type CatalogSort, filterQuery } from "@/lib/catalog-params";
import { subjectTitle } from "@/lib/catalog-subjects";
import type { Bundle, SeriesHit, WorkHit } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";
import Link from "next/link";
import { groupNum } from "@/lib/dates";

const LANGS: { id: string | undefined; label: [string, string] }[] = [
  { id: undefined, label: ["Any language", "সব ভাষা"] },
  { id: "bn", label: ["Bangla", "বাংলা"] },
  { id: "en", label: ["English", "ইংরেজি"] },
];

/** /browse: the full book list. Search, filters in the URL, "Load more". */
export function CatalogSearch({
  filters,
  hits,
  hasMore,
  stats,
  series = [],
  bundle = null,
  people = [],
  publishers = [],
  offline = false,
}: {
  filters: CatalogFilters;
  hits: WorkHit[];
  hasMore: boolean;
  stats: { works: number; editions: number; people: number } | null;
  /** Series matching the query: strong ones above the books, weaker ones below. */
  series?: SeriesHit[];
  /** The query is the ISBN of a store bundle (no book page). */
  bundle?: Bundle | null;
  /** Authors and publishers matching the query (grouped above the books). */
  people?: EntityHit[];
  publishers?: EntityHit[];
  offline?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [pending, start] = useTransition();
  const fmt = (n: number) => num(groupNum(n));
  const sort: CatalogSort = filters.sort ?? (filters.q ? "relevance" : "popular");

  const nav = (next: CatalogFilters) => {
    const qs = filterQuery(next);
    start(() => router.push(qs ? `/browse?${qs}` : "/browse", { scroll: false }));
  };
  const set = (patch: Partial<CatalogFilters>) => nav({ ...filters, ...patch });
  const narrowed = Boolean(filters.lang || filters.subject || filters.era);
  const strongSeries = series.filter((x) => x.strong);
  const weakSeries = series.filter((x) => !x.strong);

  const sorts: { id: CatalogSort; label: [string, string] }[] = [
    ...(filters.q ? [{ id: "relevance" as const, label: ["Best match", "সেরা মিল"] as [string, string] }] : []),
    { id: "popular", label: ["Popular", "জনপ্রিয়"] },
    { id: "newest", label: ["Newest", "নতুন"] },
  ];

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
          {(filters.subject || filters.era) && (
            <div className="mt-4 flex flex-wrap gap-2">
              {filters.subject && (
                <Chip active onClick={() => set({ subject: undefined })}>
                  {t(...subjectTitle(filters.subject))} <X size={14} aria-label={t("Remove", "সরান")} />
                </Chip>
              )}
              {filters.era && (
                <Chip active onClick={() => set({ era: undefined })}>
                  {t("Classics", "ক্লাসিক")} <X size={14} aria-label={t("Remove", "সরান")} />
                </Chip>
              )}
            </div>
          )}

          <Rail as="div" role="group" label={t("Sort and filter", "সাজান ও ফিল্টার")} className="mt-3 items-center gap-2 pb-1">
            {sorts.map((s) => (
              <Chip key={s.id} active={sort === s.id} onClick={() => set({ sort: s.id })}>
                {t(...s.label)}
              </Chip>
            ))}
            <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />
            {LANGS.map((l) => (
              <Chip key={l.id ?? "any"} active={filters.lang === l.id} onClick={() => set({ lang: l.id })}>
                {t(...l.label)}
              </Chip>
            ))}
          </Rail>

          <div className="mt-3" aria-busy={pending}>
            {!pending && <SeriesSection list={strongSeries} className="mb-6" />}
            {!pending && filters.q && (people.length > 0 || publishers.length > 0) && (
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
              </div>
            )}
            {!pending && filters.q && hits.length > 0 && (people.length > 0 || publishers.length > 0) && (
              <h2 className="mb-1 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">{t("Books", "বই")}</h2>
            )}
            {!pending && bundle && <BundleNotice bundle={bundle} />}
            {pending ? (
              <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
                <SkeletonWorkRows />
              </div>
            ) : (
              <WorkList
                key={filterQuery(filters)}
                initial={hits}
                hasMore={hasMore}
                filters={filters}
                empty={
                  series.length || bundle || people.length || publishers.length ? (
                    <></>
                  ) : (
                    <EmptyState
                      icon={SearchX}
                      title={filters.q ? t(`Nothing matches “${filters.q}”`, `“${filters.q}” মেলেনি`) : t("No books here yet", "এখানে এখনো বই নেই")}
                      body={filters.q ? t("Try fewer words, Banglish, or the ISBN.", "কম শব্দে, বাংলিশে বা ISBN দিয়ে চেষ্টা করুন।") : undefined}
                      action={
                        narrowed ? (
                          <Button size="sm" variant="outline" onClick={() => nav({ q: filters.q })}>
                            {t("Clear filters", "ফিল্টার মুছুন")}
                          </Button>
                        ) : undefined
                      }
                    />
                  )
                }
              />
            )}
            {!pending && <SeriesSection list={weakSeries} className="mt-8" />}
          </div>
        </>
      )}
    </>
  );
}
