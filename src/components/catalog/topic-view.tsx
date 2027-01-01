"use client";

// The page of one topic (D-125).

import { SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AuthorRail } from "@/components/catalog/authors-by-genre";
import { IconTile } from "@/components/catalog/genre-ui";
import { ListFilters } from "@/components/catalog/list-filters";
import { LiveSearch } from "@/components/catalog/live-search";
import { WorkList } from "@/components/catalog/work-list";
import { RailHead } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { ShelfRail } from "@/components/shelf/shelf-rail";
import { BackButton, EmptyState, buttonClass } from "@/components/ui";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import { groupNum } from "@/lib/dates";
import { type TopicRef, topicHref } from "@/lib/topic-ref";
import type { WorkPage } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";

export function TopicView({ topic: x, count, filters, list, authors }: { topic: TopicRef; count?: number; filters: CatalogFilters; list: WorkPage; authors: EntityHit[] }) {
  const { slug } = x;
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [pending, start] = useTransition();
  const { q } = filters;
  // The topic is the page: the URL keeps the search and the filters.
  const hrefOf = (f: CatalogFilters, page: number) => pageHref(topicHref(slug), filterQuery({ q: f.q, sort: f.sort, genre: f.genre, lang: f.lang, period: f.period }), page);
  const nav = (next: CatalogFilters) => start(() => router.push(hrefOf(next, 1), { scroll: false }));
  const search = (v: string) => start(() => router.replace(hrefOf({ ...filters, q: v || undefined, sort: filters.sort === "relevance" ? undefined : filters.sort }, 1), { scroll: false }));
  const plain = !q && !filters.genre?.length && !filters.lang && !filters.period && list.page === 1;
  const label = t(`Search in ${x.en}`, `${x.bn}: খুঁজুন`);
  return (
    <>
      <BackButton href="/topic" />
      <header className="mb-6 flex items-start gap-4 pt-2">
        <IconTile tint={x.tint} className="size-16 rounded-2xl">{x.icon}</IconTile>
        <div className="min-w-0 flex-1">
          <h1 className="font-serif text-3xl leading-tight tracking-tight">{t(x.en, x.bn)}</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {x.about && `${t(...x.about)} `}
            {count ? `${x.about ? "· " : ""}${t(`${num(groupNum(count))} books`, `${num(groupNum(count))}টি বই`)}` : ""}
          </p>
        </div>
      </header>
      <LiveSearch q={q ?? ""} onSearch={search} busy={pending} placeholder={label} label={label} />
      <ListFilters filters={filters} set={(patch) => nav({ ...filters, ...patch })} clear={() => nav({ q })} total={plain ? undefined : list.total} />
      <div className={`mt-2 transition-opacity ${pending ? "opacity-60" : ""}`} aria-busy={pending}>
        <WorkList
          list={list}
          second={!!q}
          href={(n) => hrefOf(filters, n)}
          empty={
            <EmptyState
              icon={SearchX}
              title={t("No books found", "কোনো বই পাওয়া যায়নি")}
              action={
                q ? (
                  <Link href={`/browse?q=${encodeURIComponent(q)}`} className={buttonClass("secondary", "sm")}>
                    {t("Search all books", "সব বইয়ে খুঁজুন")}
                  </Link>
                ) : undefined
              }
            />
          }
        />
      </div>
      {plain && authors.length > 3 && (
        <section aria-labelledby="h-t-authors" className="mt-10">
          <RailHead id="h-t-authors" title={t("Authors", "লেখক")} />
          <AuthorRail authors={authors} />
        </section>
      )}
      {plain && <ShelfRail url={`/api/shelves?topic=${slug}&limit=12`} id="h-t-shelves" title={t("Shelves", "শেলফ")} className="mt-8" />}
    </>
  );
}
