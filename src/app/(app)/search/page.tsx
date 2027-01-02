"use client";

import { CoverMenu } from "@/components/covers/cover-menu";
import { bookFromHit } from "@/lib/catalog-book";
import { useNames, Title } from "@/components/names";
import {
  BookOpen, ChevronRight, Clock, Drama, Library, PenTool, Search as SearchIcon, SearchX, Store, TrendingUp, UserRound, X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { RequestBookLink } from "@/components/catalog/book-request";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { BundleNotice, KindBadges, NoBanglaBadge, SeriesSection, SeriesStack, seriesCount, workHref } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { OtherTypes } from "@/components/catalog/work-list";
import { useShelves } from "@/components/library/shelves-store";
import { FollowButton } from "@/components/social/follow-button";
import { Avatar, BackButton, Badge, Button, Chip, EmptyState, Rail, SkeletonList, buttonClass } from "@/components/ui";
import { type PersonHit, characterHref, findCharacters } from "@/lib/characters";
import { trendingSearches } from "@/lib/mock/discovery";
import { PeopleHits, placeHref } from "@/components/characters/people";
import { CharacterHit } from "@/components/characters/rows";
import { type Book, getBook } from "@/lib/mock-data";
import { ensureBooks } from "@/components/book-loader";
import { nameOf } from "@/components/social/readers-store";
import { shelvesOf, useItems } from "@/components/social/use-items";
import { useRead } from "@/components/social/use-read";
import type { ReaderCard } from "@/lib/reader-match";
import { PAGE, filterQuery } from "@/lib/catalog-params";
import { useTerm } from "@/lib/i18n-terms";
import { type SearchKind, type Suggestion, searchKinds, searchOthers, shelfHref, suggestOthers } from "@/lib/search";
import type { Bundle, SeriesHit, WorkHit, WorkPage } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";
import { groupNum } from "@/lib/dates";
import { authorHref, publisherHref, seriesHref } from "@/lib/links";

const RECENT = "boio-recent-searches";
const isLatin = (s: string) => /^[\x00-\x7F]*$/.test(s);
type Filter = "all" | SearchKind;

const kindIcon = { series: Library, book: BookOpen, author: PenTool, publisher: Store, shelf: Library, reader: UserRound, character: Drama };
const kindText: Record<SearchKind | "character" | "series", [string, string]> = {
  series: ["Series", "সিরিজ"],
  book: ["Book", "বই"],
  author: ["Author", "লেখক"],
  publisher: ["Publisher", "প্রকাশক"],
  shelf: ["Shelves", "শেলফ"],
  reader: ["Reader", "পাঠক"],
  character: ["Character", "চরিত্র"],
};
const groupText: Record<SearchKind, [string, string]> = {
  book: ["Books", "বই"],
  author: ["Authors", "লেখক"],
  publisher: ["Publishers", "প্রকাশক"],
  shelf: ["Shelves", "শেলফ"],
  reader: ["Readers", "পাঠক"],
};

// Books, series, authors, publishers and characters come from the catalog, shelves and readers from the app database.
type Item =
  | Suggestion
  | { kind: "character"; id: string; label: string; alt: string; href: string }
  | { kind: "book"; id: string; label: string; alt: string; href: string; work: WorkHit }
  | { kind: "series"; id: string; label: string; alt: string; href: string; series: SeriesHit };

/** The authors and publishers the suggestions hold: the best few; all of them are in the directories. */
type Entities = { authors: EntityHit[]; publishers: EntityHit[] };
const NO_ENTITIES: Entities = { authors: [], publishers: [] };
const ENTITIES_MAX = { author: 3, publisher: 2 };
const suggestUrl = (q: string) => `/api/catalog/suggest?q=${encodeURIComponent(q.trim())}`;

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const t = useT();
  const names = useNames();
  const n = useNum();
  const tr = useTerm();
  const router = useRouter();
  const params = useSearchParams();
  const { shelves } = useShelves();
  const initialType = params.get("type");
  const [q, setQ] = useState(params.get("q") ?? "");
  const [submitted, setSubmitted] = useState(params.get("q") ?? "");
  const [filter, setFilter] = useState<Filter>(
    searchKinds.includes(initialType as SearchKind) ? (initialType as SearchKind) : "all"
  );
  const [recent, setRecent] = useState<string[]>([]);
  const [focused, setFocused] = useState(true);

  useEffect(() => {
    try {
      setRecent(JSON.parse(localStorage.getItem(RECENT) ?? "[]"));
    } catch {}
  }, []);

  // Catalog books: typeahead for `q`, results for `submitted`.
  const [bookHints, setBookHints] = useState<WorkHit[]>([]);
  const [seriesHints, setSeriesHints] = useState<SeriesHit[]>([]);
  const [series, setSeries] = useState<SeriesHit[]>([]);
  const [peopleHints, setPeopleHints] = useState<PersonHit[]>([]);
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [entityHints, setEntityHints] = useState(NO_ENTITIES);
  const [entities, setEntities] = useState(NO_ENTITIES);
  const [books, setBooks] = useState<WorkHit[]>([]);
  const [booksMore, setBooksMore] = useState(false);
  // An ISBN that is a store bundle, not a book.
  const [bundle, setBundle] = useState<Bundle | null>(null);
  /** Study books, reports and magazine issues that match (docs/catalog/types.md "Book types"). */
  const [documents, setDocuments] = useState<WorkPage>();
  const [booksFor, setBooksFor] = useState("");
  /** The book search gave no answer: that is not "nothing matches". */
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setBookHints([]);
      setSeriesHints([]);
      setPeopleHints([]);
      setEntityHints(NO_ENTITIES);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(() => {
      fetch(suggestUrl(term), { signal: ctl.signal })
        .then((r) => r.json())
        .then((d: { hits?: WorkHit[]; series?: SeriesHit[]; people?: PersonHit[] } & Partial<Entities>) => {
          setBookHints(d.hits ?? []);
          setSeriesHints(d.series ?? []);
          setPeopleHints(d.people ?? []);
          setEntityHints({ authors: d.authors ?? [], publishers: d.publishers ?? [] });
        })
        .catch(() => {});
    }, 180);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q]);
  // Series and characters whose name matches, shown above the books; authors and publishers below them.
  useEffect(() => {
    setSeries([]);
    setPeople([]);
    setEntities(NO_ENTITIES);
    setDocuments(undefined);
    if (submitted.trim().length < 2) return;
    const ctl = new AbortController();
    fetch(`/api/catalog/works?${filterQuery({ q: submitted, type: "documents" }, { limit: PAGE })}`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { hits?: WorkHit[]; hasMore?: boolean }) => setDocuments({ hits: d.hits ?? [], hasMore: Boolean(d.hasMore), page: 1 }))
      .catch(() => {});
    fetch(`/api/catalog/series?q=${encodeURIComponent(submitted)}`, { signal: ctl.signal })
      .then((r) => r.json())
      .then((d: { series?: SeriesHit[] }) => setSeries(d.series ?? []))
      .catch(() => {});
    fetch(`/api/characters/people?q=${encodeURIComponent(submitted)}`, { signal: ctl.signal })
      .then((r) => r.json())
      .then((d: { people?: PersonHit[] }) => setPeople(d.people ?? []))
      .catch(() => {});
    fetch(suggestUrl(submitted), { signal: ctl.signal })
      .then((r) => r.json())
      .then((d: Partial<Entities>) => setEntities({ authors: d.authors ?? [], publishers: d.publishers ?? [] }))
      .catch(() => {});
    return () => ctl.abort();
  }, [submitted]);
  useEffect(() => {
    setBundle(null);
    setFailed(false);
    if (!submitted) return setBooks([]);
    const ctl = new AbortController();
    fetch(`/api/catalog/works?q=${encodeURIComponent(submitted)}&limit=20`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { hits?: WorkHit[]; hasMore?: boolean; bundle?: Bundle | null }) => {
        setBooks(d.hits ?? []);
        setBundle(d.bundle ?? null);
        setBooksMore(Boolean(d.hasMore));
        setBooksFor(submitted);
      })
      .catch(() => {
        if (ctl.signal.aborted) return;
        setBooks([]);
        setBooksMore(false);
        setFailed(true);
        setBooksFor(submitted);
      });
    return () => ctl.abort();
  }, [submitted, tries]);

  const hints = useOthers(useSettled(q, 180));
  const found = useOthers(submitted);
  const opts = useMemo(() => ({ myShelves: shelves, ...found }), [shelves, found]);
  const suggestions: Item[] = useMemo(() => {
    if (!q.trim()) return [];
    const chars = findCharacters(q)
      .slice(0, 2)
      .map((c) => ({ kind: "character" as const, id: c.id as string, label: c.bn, alt: c.en, href: characterHref(c.id) }))
      .concat(peopleHints.map((p) => ({ kind: "character" as const, id: p.id, label: p.bn, alt: `${p.en} · ${p.place.title}`, href: placeHref(p.place) })))
      .slice(0, 2);
    const bookItems = bookHints.slice(0, 4).map((h) => ({
      kind: "book" as const,
      id: h.work_id,
      label: h.title,
      alt: [h.title_rom, names.by(h)].filter(Boolean).join(" · "),
      href: workHref(h),
      work: h,
    }));
    const seriesItems = seriesHints.map((x) => ({
      kind: "series" as const,
      id: x.id,
      label: x.title,
      alt: [x.title_rom, seriesCount(t, n, x.books, x.collections)].filter(Boolean).join(" · "),
      href: seriesHref(x.slug ?? x.id),
      series: x,
    }));
    const entityItem = (kind: "author" | "publisher", h: EntityHit) => {
      const [label, alt] = kind === "author" ? names.pair(h) : [h.name, h.alt];
      return { kind, id: h.id, label, alt: alt ?? "", href: (kind === "author" ? authorHref : publisherHref)(h.slug ?? h.id) };
    };
    const rest: Item[] = [
      ...entityHints.authors.slice(0, 2).map((h) => entityItem("author", h)),
      ...entityHints.publishers.slice(0, 2).map((h) => entityItem("publisher", h)),
      ...suggestOthers(q, { myShelves: shelves, ...hints }),
    ];
    // A series leads only when the query names it; a weaker name match follows the books.
    const strong = seriesItems.filter((x) => x.series.strong).slice(0, 2);
    const weak = seriesItems.filter((x) => !x.series.strong).slice(0, 1);
    return [...strong, ...chars, ...bookItems, ...weak, ...rest].slice(0, 9);
  }, [q, shelves, hints, bookHints, seriesHints, peopleHints, entityHints, t, n, names]);
  const others = useMemo(() => searchOthers(submitted, opts), [submitted, opts]);
  const results = { ...others, book: books, author: submitted ? entities.authors : [], publisher: submitted ? entities.publishers : [] };
  const shownSeries = submitted ? series : [];
  const strongSeries = shownSeries.filter((x) => x.strong);
  const weakSeries = shownSeries.filter((x) => !x.strong);
  const total = searchKinds.reduce((sum, k) => sum + results[k].length, 0) + shownSeries.length;
  const count = total + people.length + (filter === "all" || filter === "book" ? (documents?.hits.length ?? 0) : 0);
  const booksLoading = Boolean(submitted) && booksFor !== submitted;

  const remember = (v: string) => {
    const next = [v, ...recent.filter((r) => r !== v)].slice(0, 6);
    setRecent(next);
    try {
      localStorage.setItem(RECENT, JSON.stringify(next));
    } catch {}
  };

  const commit = (term: string) => {
    const v = term.trim();
    if (!v) return;
    setQ(v);
    setSubmitted(v);
    setFocused(false);
    remember(v);
    const sp = new URLSearchParams({ q: v });
    if (filter !== "all") sp.set("type", filter);
    router.replace(`/search?${sp}`, { scroll: false });
  };

  const pickFilter = (f: Filter) => {
    setFilter(f);
    const sp = new URLSearchParams();
    if (submitted) sp.set("q", submitted);
    if (f !== "all") sp.set("type", f);
    router.replace(`/search${sp.size ? `?${sp}` : ""}`, { scroll: false });
  };

  // "Himu ↔ হিমু" when the reader typed one script and the top book is in the other.
  const top = results.book[0];
  const bridge = submitted && top && isLatin(submitted) !== isLatin(top.title) ? `${submitted} ↔ ${top.title}` : null;
  const bookCount = books.length + (booksMore ? "+" : "");
  const countOf = (k: SearchKind) => (k === "book" ? bookCount : results[k].length + ((k === "author" || k === "publisher") && results[k].length >= ENTITIES_MAX[k] ? "+" : ""));
  const showDropdown = focused && q.trim().length > 0 && suggestions.length > 0;
  const chips: Filter[] = ["all", ...searchKinds];
  const shown = (k: SearchKind) => filter === "all" || filter === k;
  const limit = filter === "all" ? 4 : Infinity;
  const char = submitted ? findCharacters(submitted)[0] : undefined;

  return (
    <>
      <div className="flex items-center gap-1">
        <BackButton />
        <form
          role="search"
          className="relative mb-1 flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            commit(q);
          }}
        >
          <SearchIcon size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            autoFocus
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setFocused(true);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={t("Books, authors, shelves… Himu", "বই, লেখক, শেলফ… হিমু")}
            aria-label={t("Search", "খুঁজুন")}
            role="combobox"
            aria-expanded={showDropdown}
            aria-controls="suggestions"
            aria-autocomplete="list"
            className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 text-base outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setSubmitted("");
              }}
              aria-label={t("Clear search", "মুছুন")}
              className="absolute right-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <X size={16} aria-hidden />
            </button>
          )}

          {showDropdown && (
            <ul id="suggestions" role="listbox" className="absolute inset-x-0 top-14 z-30 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl">
              {suggestions.map((s) => {
                const Icon = kindIcon[s.kind];
                return (
                  <li key={`${s.kind}-${s.id}`} role="option" aria-selected={false}>
                    <Link
                      href={s.href}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => q.trim() && remember(q.trim())}
                      className="flex min-h-12 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-surface-2"
                    >
                      {s.kind === "book" ? (
                        <span className="w-8 shrink-0">
                          <CatalogCover id={s.work.work_id} title={s.work.title} author={s.work.authors ?? ""} authorEn={s.work.authors_en} url={s.work.cover_url} size="sm" fill />
                        </span>
                      ) : s.kind === "series" ? (
                        <SeriesStack covers={s.series.covers} size="sm" />
                      ) : (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
                          <Icon size={16} aria-hidden />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-medium ${s.kind === "book" || s.kind === "series" ? "font-serif" : ""}`}>{s.label}</span>
                        <span className="block truncate text-xs text-ink-soft">{s.alt}</span>
                      </span>
                      {s.kind === "book" && s.work.kind === "collection" ? (
                        <Badge tone="forest">{t("Collection", "সংকলন")}</Badge>
                      ) : (
                        <Badge tone={s.kind === "series" ? "gold" : "neutral"}>{t(...kindText[s.kind])}</Badge>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </form>
      </div>

      <Rail as="div" role="group" label={t("Filter results", "ফলাফল ফিল্টার")} className="mt-3 gap-2 pb-1">
        {chips.map((c) => (
          <Chip key={c} active={filter === c} onClick={() => pickFilter(c)}>
            {c === "all" ? t("All", "সব") : t(...groupText[c])}
            {submitted && c !== "all" && results[c].length > 0 && (
              <span className="tabular-nums opacity-70">{n(countOf(c))}</span>
            )}
          </Chip>
        ))}
      </Rail>

      {!submitted ? (
        <div className="mt-6 flex flex-col gap-6">
          {recent.length > 0 && (
            <section>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-ink-soft">{t("Recent", "সাম্প্রতিক")}</h2>
                <button
                  onClick={() => {
                    setRecent([]);
                    try {
                      localStorage.removeItem(RECENT);
                    } catch {}
                  }}
                  className="min-h-9 rounded-full px-2 text-sm font-medium text-forest underline-offset-4 hover:underline"
                >
                  {t("Clear", "মুছুন")}
                </button>
              </div>
              <ul>
                {recent.map((r) => (
                  <li key={r}>
                    <button
                      onClick={() => commit(r)}
                      className="-mx-2 flex h-11 w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-2"
                    >
                      <Clock size={16} className="shrink-0 text-ink-soft" aria-hidden /> <span className="truncate">{r}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h2 className="mb-2 font-display text-sm font-semibold text-ink-soft">{t("Trending", "ট্রেন্ডিং")}</h2>
            <div className="flex flex-wrap gap-2">
              {trendingSearches.map((x) => (
                <button key={x} onClick={() => commit(x)} className={buttonClass("outline", "sm", "gap-1.5 px-3 font-medium")}>
                  <TrendingUp size={14} className="text-gold" aria-hidden /> {x}
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="mt-4">
          <p className="mb-4 flex flex-wrap items-center gap-2 text-sm text-ink-soft" aria-live="polite">
            {t(`${count} results`, `${n(count)}টি ফলাফল`)}
            {bridge && <Badge>{bridge}</Badge>}
          </p>

          {char && shown("book") && <CharacterHit c={char} />}
          {submitted && shown("book") && <PeopleHits people={people} />}

          {strongSeries.length > 0 && shown("book") && <SeriesSection list={strongSeries} className="mb-8" />}

          {bundle && !booksLoading && shown("book") && <BundleNotice bundle={bundle} className="mb-8" />}

          {total === 0 && booksLoading ? (
            <SkeletonList rows={3} />
          ) : failed && shown("book") ? (
            <div role="alert" className="py-10 text-center">
              <p>{t("Couldn't load", "লোড হয়নি")}</p>
              <Button
                size="sm"
                variant="outline"
                className="mt-3"
                onClick={() => {
                  setBooksFor("");
                  setTries((x) => x + 1);
                }}
              >
                {t("Try again", "আবার চেষ্টা করুন")}
              </Button>
            </div>
          ) : total === 0 && (bundle || people.length > 0 || documents?.hits.length) && !failed ? null : total === 0 ? (
            <EmptyState
              icon={SearchX}
              title={char ? t(`No books for “${submitted}”`, `“${submitted}” দিয়ে বই মেলেনি`) : t(`Nothing matches “${submitted}”`, `“${submitted}” মেলেনি`)}
              action={
                <div className="flex flex-col items-center gap-1">
                  <Link href="/browse" className={buttonClass("outline", "sm")}>
                    {t("Browse", "ব্রাউজ")}
                  </Link>
                  <RequestBookLink title={submitted} />
                </div>
              }
            />
          ) : (
            <div className="flex flex-col gap-8">
              {searchKinds.filter(shown).map((k) => {
                const list = results[k];
                if (!list.length) {
                  return filter === k ? <EmptyState key={k} compact icon={SearchX} title={t("No matches here", "এখানে কিছু মেলেনি")} /> : null;
                }
                return (
                  <section key={k} aria-labelledby={`g-${k}`}>
                    <div className="mb-2 flex items-center justify-between">
                      <h2 id={`g-${k}`} className="font-display text-lg font-bold tracking-tight">
                        {t(...groupText[k])}{" "}
                        <span className="text-sm font-normal text-ink-soft tabular-nums">{n(countOf(k))}</span>
                      </h2>
                      {k === "book" ? (
                        <Link
                          href={`/browse?q=${encodeURIComponent(submitted)}`}
                          className="inline-flex items-center gap-0.5 text-sm font-semibold text-forest underline-offset-4 hover:underline"
                        >
                          {t("All books", "সব বই")} <ChevronRight size={16} aria-hidden />
                        </Link>
                      ) : k === "author" || k === "publisher" ? (
                        <Link
                          href={`/${k}s?q=${encodeURIComponent(submitted)}`}
                          className="inline-flex items-center gap-0.5 text-sm font-semibold text-forest underline-offset-4 hover:underline"
                        >
                          {t("All", "সব")} <ChevronRight size={16} aria-hidden />
                        </Link>
                      ) : filter === "all" && list.length > limit && (
                        <button
                          onClick={() => pickFilter(k)}
                          className="inline-flex items-center gap-0.5 text-sm font-semibold text-forest underline-offset-4 hover:underline"
                        >
                          {t("All", "সব")} <ChevronRight size={16} aria-hidden />
                        </button>
                      )}
                    </div>
                    <ul className="divide-y divide-line">
                      {k === "book" &&
                        results.book.slice(0, limit).map((b) => (
                          <Row
                            key={b.work_id}
                            href={workHref(b)}
                            book={bookFromHit(b)}
                            lead={<CatalogCover id={b.work_id} title={names.title(b)} author={b.authors ?? ""} authorEn={b.authors_en} url={b.cover_url} size="sm" />}
                          >
                            <p className="font-serif text-lg leading-snug"><Title b={b} /></p>
                            <p className="break-words text-sm text-ink-soft">
                              {[b.title_rom !== names.title(b) && b.title_rom, names.by(b)].filter(Boolean).join(" · ")}
                            </p>
                            {(b.year || b.no_bangla || b.kind_hint || (b.kind && b.kind !== "single")) && (
                              <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                                {b.year ? <span>{n(b.year)}</span> : null}
                                <KindBadges h={b} />
                                <NoBanglaBadge h={b} />
                              </p>
                            )}
                          </Row>
                        ))}
                      {k === "author" &&
                        results.author.map((a) => {
                          const [name, alt] = names.pair(a);
                          return (
                            <Row key={a.id} href={authorHref(a.slug ?? a.id)} lead={<Avatar name={a.alt ?? a.name} photo={a.photo} />}>
                              <p className="font-medium">{name}</p>
                              <p className="text-sm text-ink-soft">{[alt, `${n(groupNum(a.works))} ${t("books", "বই")}`].filter(Boolean).join(" · ")}</p>
                            </Row>
                          );
                        })}
                      {k === "publisher" &&
                        results.publisher.map((p) => (
                          <Row
                            key={p.id}
                            href={publisherHref(p.slug ?? p.id)}
                            lead={
                              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-forest-soft font-serif text-xl text-forest" aria-hidden>
                                {[...p.name][0]}
                              </span>
                            }
                          >
                            <p className="font-medium">{p.name}</p>
                            <p className="text-sm text-ink-soft">{[p.alt, `${n(groupNum(p.works))} ${t("books", "বই")}`].filter(Boolean).join(" · ")}</p>
                          </Row>
                        ))}
                      {k === "shelf" &&
                        results.shelf.slice(0, limit).map((s) => (
                          <Row key={s.id} href={shelfHref(s)} lead={<ShelfLead bookIds={s.bookIds} />}>
                            <p className="font-medium">{s.name}</p>
                            <p className="text-sm text-ink-soft">
                              {s.mine ? t("Your shelves", "আপনার শেলফ") : nameOf(s.owner)} · {n(s.bookIds.length)} {t("books", "বই")}
                            </p>
                          </Row>
                        ))}
                      {k === "reader" &&
                        results.reader.slice(0, limit).map((p) => (
                          <li key={p.handle} className="flex items-center gap-2">
                            <Link href={`/u/${p.handle}`} className="-mx-2 flex min-w-0 flex-1 items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                              <Avatar name={p.name} />
                              <span className="min-w-0">
                                <span className="block font-medium">{p.name}</span>
                                <span className="block truncate text-sm text-ink-soft">
                                  @{p.handle}
                                  {p.location && ` · ${tr(p.location)}`}
                                </span>
                              </span>
                            </Link>
                            <FollowButton handle={p.handle} />
                          </li>
                        ))}
                    </ul>
                  </section>
                );
              })}
              {weakSeries.length > 0 && shown("book") && <SeriesSection list={weakSeries} />}
              {shown("book") && !booksLoading && <RequestBookLink title={submitted} className="self-center" />}
            </div>
          )}
          {shown("book") && !booksLoading && (
            <OtherTypes list={documents} filters={{ q: submitted, type: "documents" }} title={t("Study & reference documents", "পড়াশোনা ও দলিল")} open={total === 0} />
          )}
        </div>
      )}
    </>
  );
}

/** The value once it has stopped changing: no request for every letter. */
function useSettled(value: string, ms: number) {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Readers and public shelves for these words, found by the server. */
function useOthers(words: string) {
  const term = words.trim();
  const ask = term.length > 1 ? encodeURIComponent(term) : null;
  const { data } = useRead<{ readers: ReaderCard[] }>(ask && `/api/readers/find?q=${ask}`);
  const { items } = useItems(ask && `/api/shelves?q=${ask}`);
  return useMemo(() => ({ readers: data?.readers ?? [], shelves: shelvesOf(items) }), [data, items]);
}

/** `book`: a book's row, with the quick actions of its cover. */
function Row({ href, lead, book, children }: { href: string; lead: React.ReactNode; book?: Book; children: React.ReactNode }) {
  const link = (
    <Link href={href} className="-mx-2 flex items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
      {lead}
      <div className="min-w-0">{children}</div>
    </Link>
  );
  return (
    <li>
      {book ? (
        <CoverMenu book={book} layout="row">
          {link}
        </CoverMenu>
      ) : (
        link
      )}
    </li>
  );
}

/** Two overlapping covers for a shelf row. */
function ShelfLead({ bookIds }: { bookIds: string[] }) {
  const [, redraw] = useState(0);
  const first = bookIds.slice(0, 2).join();
  useEffect(() => {
    let gone = false;
    void ensureBooks(first.split(",")).then((added) => added && !gone && redraw((n) => n + 1));
    return () => {
      gone = true;
    };
  }, [first]);
  const bs = bookIds.map(getBook).filter((b): b is Book => Boolean(b)).slice(0, 2);
  return (
    <span className="relative h-21 w-20 shrink-0" aria-hidden>
      {bs.map((b, i) => (
        <span key={b.id} className="absolute top-0 w-14" style={{ left: i * 22, zIndex: 2 - i }}>
          <BookCover book={b} size="sm" fill />
        </span>
      ))}
    </span>
  );
}
