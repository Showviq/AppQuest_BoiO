"use client";

// Topics (D-125): cards on Discover and /topic, and the page of one topic. The list and its rules: lib/topics.ts.

import { ChevronDown, SearchX } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AuthorRail } from "@/components/catalog/authors-by-genre";
import { GenreIcon, GenreTile } from "@/components/catalog/genre-ui";
import { ListFilters } from "@/components/catalog/list-filters";
import { LiveSearch } from "@/components/catalog/live-search";
import { WorkList } from "@/components/catalog/work-list";
import { RailHead } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { ShelfRail } from "@/components/shelf/shelf-rail";
import { BackButton, EmptyState, PageTitle, Rail, buttonClass } from "@/components/ui";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import { groupNum } from "@/lib/dates";
import { FEATURED_TOPICS, LIBERATION_WAR, TOPICS, TOPIC_GROUPS, TOPIC_MIN, type Topic, findTopics, getTopic, matchesLiberationWar, topicHref } from "@/lib/topics";
import type { WorkPage } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";

type Counts = Record<string, number>;
const offered = (counts: Counts) => TOPICS.filter((x) => (counts[x.slug] ?? 0) >= TOPIC_MIN);

function TopicCard({ x, count }: { x: Topic; count?: number }) {
  const t = useT();
  const num = useNum();
  return (
    <Link href={topicHref(x.slug)} className="group flex h-full min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2">
      <GenreIcon g={x} className="size-10" size={20} />
      <span className="min-w-0">
        <span className="line-clamp-2 block text-sm font-semibold leading-tight group-hover:text-forest">{t(x.en, x.bn)}</span>
        {!!count && (
          <span className="mt-0.5 block text-2xs tabular-nums text-ink-soft">
            {num(groupNum(count))} {t("books", "বই")}
          </span>
        )}
      </span>
    </Link>
  );
}

/** Discover's row: 1971 (a genre) first, then a few topics of each kind. */
export function TopicRail({ counts, genreCounts }: { counts: Counts; genreCounts: Counts }) {
  const t = useT();
  const list = offered(counts)
    .filter((x) => FEATURED_TOPICS.includes(x.slug))
    .sort((a, b) => FEATURED_TOPICS.indexOf(a.slug) - FEATURED_TOPICS.indexOf(b.slug));
  if (!list.length) return null;
  return (
    <section aria-labelledby="h-d-topics" className="mt-8">
      <RailHead id="h-d-topics" title={t("Topics", "বিষয়")} href="/topic" more={t("See all", "সব দেখুন")} />
      <Rail className="gap-2 pb-2">
        <li className="w-48 shrink-0">
          <GenreTile g={LIBERATION_WAR} count={genreCounts[LIBERATION_WAR.slug]} row />
        </li>
        {list.map((x) => (
          <li key={x.slug} className="w-48 shrink-0">
            <TopicCard x={x} count={counts[x.slug]} />
          </li>
        ))}
      </Rail>
    </section>
  );
}

/** A group shows this many until it is opened (two rows from sm). */
const GROUP_SHOWN = 6;
const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3";

/** Every topic, in its groups, the largest first; typing narrows them to one list. */
export function TopicIndex({ counts, genreCounts }: { counts: Counts; genreCounts: Counts }) {
  const t = useT();
  const num = useNum();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const list = useMemo(() => offered(counts).sort((a, b) => (counts[b.slug] ?? 0) - (counts[a.slug] ?? 0)), [counts]);
  const label = t("Find a topic", "বিষয় খুঁজুন");
  const war = (
    <li>
      <GenreTile g={LIBERATION_WAR} count={genreCounts[LIBERATION_WAR.slug]} row />
    </li>
  );
  const cards = (xs: Topic[]) =>
    xs.map((x) => (
      <li key={x.slug}>
        <TopicCard x={x} count={counts[x.slug]} />
      </li>
    ));
  const wanted = q.trim().length > 1 ? new Set(findTopics(q).map((x) => x.slug)) : null;
  const hits = wanted && list.filter((x) => wanted.has(x.slug));
  const warHit = matchesLiberationWar(q);
  return (
    <>
      <BackButton href="/discover" />
      <PageTitle>{t("Topics", "বিষয়")}</PageTitle>
      <LiveSearch q="" onSearch={setQ} placeholder={label} label={label} />
      {hits ? (
        hits.length || warHit ? (
          <ul className={`mt-5 ${GRID}`}>
            {warHit && war}
            {cards(hits)}
          </ul>
        ) : (
          <EmptyState
            icon={SearchX}
            title={t("No such topic yet", "এই বিষয়টি এখনো নেই")}
            action={
              <Link href={`/browse?q=${encodeURIComponent(q.trim())}`} className={buttonClass("secondary", "sm")}>
                {t("Search all books", "সব বইয়ে খুঁজুন")}
              </Link>
            }
          />
        )
      ) : (
        TOPIC_GROUPS.map((g) => {
          const all = list.filter((x) => x.group === g.id);
          if (!all.length) return null;
          const first = g.id === "event" ? GROUP_SHOWN - 1 : GROUP_SHOWN;
          const whole = open.includes(g.id) || all.length <= first + 1;
          return (
            <section key={g.id} aria-labelledby={`h-t-${g.id}`} className="mt-7">
              <h2 id={`h-t-${g.id}`} className="mb-3 font-display text-xl font-extrabold tracking-tight">
                {t(g.en, g.bn)}
              </h2>
              <ul className={GRID}>
                {g.id === "event" && war}
                {cards(whole ? all : all.slice(0, first))}
              </ul>
              {!whole && (
                <button type="button" onClick={() => setOpen([...open, g.id])} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-forest underline-offset-4 hover:underline">
                  {t(`${num(all.length - first)} more`, `আরও ${num(all.length - first)}টি`)} <ChevronDown size={16} aria-hidden />
                </button>
              )}
            </section>
          );
        })
      )}
    </>
  );
}

const chip = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-strong/60 bg-surface pl-1.5 pr-3 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

/** On a book's page, under its genres. */
export function TopicChips({ topics, max = 4, className = "" }: { topics: Topic[]; max?: number; className?: string }) {
  const t = useT();
  if (!topics.length) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label={t("Topics", "বিষয়")}>
      {topics.slice(0, max).map((x) => (
        <li key={x.slug}>
          <Link href={topicHref(x.slug)} className={chip}>
            <GenreIcon g={x} size={12} className="size-5" />
            {t(x.en, x.bn)}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function TopicView({ slug, count, filters, list, authors }: { slug: string; count?: number; filters: CatalogFilters; list: WorkPage; authors: EntityHit[] }) {
  const x = getTopic(slug)!;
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
        <GenreIcon g={x} className="size-16 rounded-2xl" size={30} />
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
