"use client";

import { useNames } from "@/components/names";
import { BookX, Search as SearchIcon, SearchX, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { SeriesCard, SkeletonWorkRows } from "@/components/catalog/parts";
import { WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { BackButton, Button, Card, Chip, EmptyState, PortraitLetter, Rail, Spinner, Stat, Tabs } from "@/components/ui";
import { type CatalogFilters, filterQuery, pageHref } from "@/lib/catalog-params";
import type { Person, Publisher, SeriesHit, WorkPage } from "@/server/catalog/db";
import { groupNum } from "@/lib/dates";

/** A publisher's country (catalog.publisher.country); "other" is not shown. */
const COUNTRY: Record<string, [string, string]> = { BD: ["Bangladesh", "বাংলাদেশ"], IN: ["India", "ভারত"] };

const ROLE: Record<string, [string, string]> = {
  author: ["Books", "বই"],
  translator: ["Translated", "অনূদিত"],
  narrator: ["Narrated", "কণ্ঠ দিয়েছেন"],
  editor: ["Edited", "সম্পাদিত"],
  illustrator: ["Illustrated", "চিত্রিত"],
};

/** Works from which a page offers "Search these books": a publisher's readers come to find a book, an author's list is read. */
const SEARCH_FROM = { author: 70, publisher: 1 };

/** Boi-O layer on an author / publisher page (verified profile, storefront …). All optional. */
export type EntityLayer = {
  /** Next to the name, e.g. a verified badge. */
  badge?: React.ReactNode;
  /** Replaces the initial / avatar. */
  avatar?: React.ReactNode;
  /** Colours the block with the name and the counts: what is drawn behind them. */
  band?: React.ReactNode;
  /** A banner above the name. */
  cover?: React.ReactNode;
  /** A first tab before "Books", opened unless the visitor asked for the books. */
  home?: React.ReactNode;
  /** Under the stats: follow buttons, bio, offers … */
  extra?: React.ReactNode;
  /** More tabs after "Books" (reviews, upcoming …). Without any, the list shows on its own. */
  tabs?: { id: string; label: string; content: React.ReactNode }[];
  /** The one to open first (?tab=); unknown = Books. */
  tab?: string;
};

/**
 * The one page per author / publisher (/author/<slug>, /publisher/<slug>): names, counts and all
 * their works from the catalog (Popular / Newest, numbered pages), plus an optional Boi-O layer.
 */
export function EntityView(
  props: {
    filters: CatalogFilters;
    list: WorkPage;
    layer?: EntityLayer;
    /** An author's sets (volumes and boxed sets), one card each above the list; not while searching. */
    sets?: SeriesHit[];
  } & (
    | { kind: "author"; person: Person }
    | { kind: "publisher"; publisher: Publisher }
  ),
) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const path = usePathname();
  const [pending, start] = useTransition();
  const { filters, list, layer, sets = [] } = props;
  // Searching, sorting and turning pages keep to the books.
  const inBooks = Boolean(filters.q || filters.sort || list.page > 1 || layer?.tab === "books");
  const asked = layer?.tabs?.some((x) => x.id === layer.tab) ? layer.tab! : layer?.home && !inBooks ? "home" : "books";
  const hasTabs = Boolean(layer?.tabs?.length || layer?.home);
  const [tab, setTab] = useState(asked);
  useEffect(() => setTab(asked), [asked]);

  const names = useNames();
  const [name, alt] =
    props.kind === "author"
      ? names.person(props.person)
      : [props.publisher.name_bn ?? props.publisher.name_en ?? "", props.publisher.name_bn ? props.publisher.name_en : null];
  const born = props.kind === "author" ? (props.person.born ?? props.person.profile?.born?.year) : null;
  const died = props.kind === "author" ? (props.person.died ?? props.person.profile?.died?.year) : null;
  const life =
    born || died
      ? `${born ? num(born) : "?"}–${died ? num(died) : ""}`
      : props.kind === "publisher"
        ? [props.publisher.city, props.publisher.country && COUNTRY[props.publisher.country] && t(...COUNTRY[props.publisher.country])]
            .filter(Boolean)
            .join(", ") || null
        : null;
  const stats: { value: number; label: string }[] =
    props.kind === "author"
      ? props.person.roles.filter((r) => ROLE[r.role]).map((r) => ({ value: r.works, label: t(...ROLE[r.role]) }))
      : [
          { value: props.publisher.works, label: t("Books", "বই") },
          { value: props.publisher.editions, label: t("Editions", "সংস্করণ") },
        ];
  const q = filters.q ?? "";
  const sort = filters.sort ?? (q ? "relevance" : "popular");
  const total = props.kind === "author" ? Math.max(0, ...props.person.roles.map((r) => r.works)) : props.publisher.works;
  const searchable = total >= SEARCH_FROM[props.kind] || Boolean(q);
  const [term, setTerm] = useState(q);
  // Follow the URL when it changes from outside (Back), not when it catches up with typing.
  const sent = useRef(q);
  useEffect(() => {
    if (q !== sent.current) setTerm(q);
    sent.current = q;
  }, [q]);
  // The URL holds the search and sort: shareable, and Back works. A sort left at its default is dropped.
  const go = (nq: string, ns?: string) => {
    const sp = new URLSearchParams();
    if (layer?.home) sp.set("tab", "books");
    if (nq) sp.set("q", nq);
    if (ns && ns !== (nq ? "relevance" : "popular")) sp.set("sort", ns);
    sent.current = nq;
    const qs = sp.toString();
    start(() => router.replace(qs ? `${path}?${qs}` : path, { scroll: false }));
  };
  // Search as you type, after a short pause; a new term starts at Best match.
  useEffect(() => {
    const v = term.trim();
    if (v === q) return;
    const timer = setTimeout(() => go(v), 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [term]);
  const sorts = [...(q ? (["relevance"] as const) : []), "popular", "newest"] as const;
  const SORT_LABEL: Record<string, [string, string]> = {
    relevance: ["Best match", "সেরা মিল"],
    popular: ["Popular", "জনপ্রিয়"],
    newest: ["Newest", "নতুন"],
  };

  return (
    <>
      <BackButton />
      {layer?.cover}

      <div className={layer?.band ? `pub-band relative -mx-4 overflow-hidden px-4 pb-3 pt-4 lg:mx-0 lg:px-6 ${layer.cover ? "lg:rounded-b-2xl" : "lg:rounded-2xl"}` : ""}>
      {layer?.band}
      <div className="relative flex items-center gap-4 overflow-hidden">
        {!layer?.band && <Kalka className="pointer-events-none absolute -right-2 top-0 h-24 w-18 text-rose opacity-15" />}
        {layer?.avatar ? (
          layer.avatar
        ) : props.kind === "author" ? (
          <PortraitLetter name={alt ?? name} />
        ) : (
          <span aria-hidden className="grid size-20 shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-3xl text-forest">
            {[...name][0]}
          </span>
        )}
        <div className="relative min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
            {props.kind === "author" ? t("Writer", "লেখক") : t("Publisher", "প্রকাশক")}
          </p>
          <h1 className="flex flex-wrap items-center gap-1.5 break-words font-serif text-2xl leading-tight">
            {name}
            {layer?.badge}
          </h1>
          {alt && <p className="text-ink-soft">{alt}</p>}
          {life && <p className="text-sm text-ink-soft">{life}</p>}
        </div>
      </div>

      {layer?.band && stats.length > 0 && (
        <p className="relative mt-3 flex gap-5 text-sm">
          {stats.map((s) => (
            <span key={s.label}>
              <b className="text-lg tabular-nums">{num(groupNum(s.value))}</b> {s.label}
            </span>
          ))}
        </p>
      )}
      </div>

      {!layer?.band && stats.length > 0 && (
        <Card className="mt-5 flex divide-x divide-line py-4">
          {stats.slice(0, 3).map((s) => (
            <div key={s.label} className="flex-1">
              <Stat value={num(groupNum(s.value))} label={s.label} />
            </div>
          ))}
        </Card>
      )}

      {layer?.extra}

      {hasTabs ? (
        <div className="mt-6">
          <Tabs
            tabs={[...(layer?.home ? [{ id: "home", label: t("Home", "হোম") }] : []), { id: "books", label: t("Books", "বই") }, ...(layer?.tabs ?? []).map(({ id, label }) => ({ id, label }))]}
            value={tab}
            onChange={setTab}
            label={props.kind === "author" ? t("Author", "লেখক") : t("Publisher", "প্রকাশক")}
          />
        </div>
      ) : null}
      {searchable && (tab === "books" || tab === "home") && (
        <form
          role="search"
          className={`relative mb-3 ${hasTabs ? "mt-4" : "mt-6"}`}
          onSubmit={(e) => {
            e.preventDefault();
            go(term.trim());
          }}
        >
          <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            enterKeyHint="search"
            placeholder={t("Search these books", "এই বইগুলোতে খুঁজুন")}
            aria-label={props.kind === "author" ? t("Search this author’s books", "এই লেখকের বই খুঁজুন") : t("Search this publisher’s books", "এই প্রকাশকের বই খুঁজুন")}
            className="h-11 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 shadow-xs outline-none placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
          />
          <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
            {pending && <Spinner size={16} className="mr-1 text-ink-soft" />}
            {term && (
              <button
                type="button"
                onClick={() => setTerm("")}
                aria-label={t("Clear search", "মুছুন")}
                className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                <X size={16} aria-hidden />
              </button>
            )}
          </span>
        </form>
      )}
      {tab === "home" && layer?.home}
      {tab !== "books" && layer?.tabs?.find((x) => x.id === tab)?.content}

      <div id="books" hidden={tab !== "books"} className={`scroll-mt-20 ${hasTabs || searchable ? "" : "mt-6"}`}>
      <Rail as="div" role="group" label={t("Sort", "সাজান")} className="gap-2 pb-1">
        {sorts.map((s) => (
          <Chip key={s} active={sort === s} onClick={() => go(q, s)}>
            {t(...SORT_LABEL[s])}
          </Chip>
        ))}
      </Rail>

      {!q && list.page === 1 && sets.length > 0 && !pending && (
        <section aria-labelledby="g-sets" className="mt-3">
          <h2 id="g-sets" className="mb-2 font-display text-lg font-bold tracking-tight">
            {t("Sets and volumes", "খণ্ড ও সেট")} <span className="text-sm font-normal text-ink-soft tabular-nums">{num(sets.length)}</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {sets.map((s) => (
              <li key={s.id}>
                <SeriesCard s={s} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-3" aria-busy={pending}>
        {pending ? (
          <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
            <SkeletonWorkRows />
          </div>
        ) : (
          <WorkList
            list={list}
            second={Boolean(filters.q)}
            href={(n) => pageHref(path, filterQuery({ q: filters.q, sort: filters.sort }, layer?.home ? { tab: "books" } : {}), n, "#books")}
            empty={
              q ? (
                <EmptyState
                  icon={SearchX}
                  title={t("No books match", "কোনো বই মেলেনি")}
                  action={
                    <Button variant="outline" onClick={() => setTerm("")}>
                      {t("Clear search", "খোঁজা মুছুন")}
                    </Button>
                  }
                />
              ) : (
                <EmptyState icon={BookX} title={t("No books listed yet", "এখনো কোনো বই তালিকায় নেই")} />
              )
            }
          />
        )}
      </div>
      </div>
    </>
  );
}
