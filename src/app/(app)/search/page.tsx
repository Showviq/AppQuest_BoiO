"use client";

import {
  BookOpen, ChevronRight, Clock, Drama, Library, PenTool, Search as SearchIcon, SearchX, Store, TrendingUp, UserRound, X,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useShelves } from "@/components/library/shelves-store";
import { FollowButton } from "@/components/social/follow-button";
import { Stars } from "@/components/stars";
import { Avatar, BackButton, Badge, Chip, EmptyState, Rail, buttonClass } from "@/components/ui";
import { matchCharacters, trendingSearches } from "@/lib/mock/discovery";
import { type Book, getBook } from "@/lib/mock-data";
import { getPerson } from "@/lib/mock/people";
import { useTerm } from "@/lib/i18n-terms";
import {
  type SearchKind, type Suggestion, authorRating, resultCount, searchAll, searchKinds, shelfHref, suggestAll,
} from "@/lib/search";

const RECENT = "boio-recent-searches";
const isLatin = (s: string) => /^[\x00-\x7F]*$/.test(s);
type Filter = "all" | SearchKind;

const kindIcon = { book: BookOpen, author: PenTool, publisher: Store, shelf: Library, reader: UserRound, character: Drama };
const kindText: Record<SearchKind | "character", [string, string]> = {
  book: ["Book", "বই"],
  author: ["Author", "লেখক"],
  publisher: ["Publisher", "প্রকাশক"],
  shelf: ["Shelf", "শেলফ"],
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

type Item = Suggestion | { kind: "character"; id: string; label: string; alt: string; href: string };

export default function SearchPage() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}

function SearchInner() {
  const t = useT();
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

  const opts = useMemo(() => ({ myShelves: shelves }), [shelves]);
  const suggestions: Item[] = useMemo(() => {
    if (!q.trim()) return [];
    const chars = matchCharacters(q)
      .slice(0, 2)
      .map((c) => ({ kind: "character" as const, id: c.id, label: c.label, alt: c.alt, href: `/book/${c.bookId}` }));
    return [...chars, ...suggestAll(q, opts)].slice(0, 9);
  }, [q, opts]);
  const results = useMemo(() => searchAll(submitted, opts), [submitted, opts]);
  const total = resultCount(results);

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
  const showDropdown = focused && q.trim().length > 0 && suggestions.length > 0;
  const chips: Filter[] = ["all", ...searchKinds];
  const shown = (k: SearchKind) => filter === "all" || filter === k;
  const limit = filter === "all" ? 4 : Infinity;
  const char = submitted ? matchCharacters(submitted)[0] : undefined;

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
            className="h-12 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-12 text-base outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong"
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
                          <BookCover book={s.book} size="sm" fill />
                        </span>
                      ) : (
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-forest-soft text-forest">
                          <Icon size={16} aria-hidden />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-medium ${s.kind === "book" ? "font-serif" : ""}`}>{s.label}</span>
                        <span className="block truncate text-xs text-ink-soft">{s.alt}</span>
                      </span>
                      <Badge>{t(...kindText[s.kind])}</Badge>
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
            {submitted && c !== "all" && results[c].length > 0 && <span className="tabular-nums opacity-70">{n(results[c].length)}</span>}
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
            {t(`${total} results`, `${n(total)}টি ফলাফল`)}
            {bridge && <Badge>{bridge}</Badge>}
          </p>

          {char && shown("book") && (
            <Link
              href={`/book/${char.bookId}`}
              className="mb-4 flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 shadow-xs hover:border-line-strong"
            >
              <span className="grid size-8 place-items-center rounded-full bg-forest-soft text-forest">
                <Drama size={16} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate">
                <span className="font-medium">{char.label}</span> <span className="text-sm text-ink-soft">· {char.alt}</span>
              </span>
              <Badge>{t("Character", "চরিত্র")}</Badge>
            </Link>
          )}

          {total === 0 ? (
            <EmptyState
              icon={SearchX}
              title={t(`Nothing matches “${submitted}”`, `“${submitted}” মেলেনি`)}
              action={
                <Link href="/browse" className={buttonClass("outline", "sm")}>
                  {t("Browse", "ব্রাউজ")}
                </Link>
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
                        {t(...groupText[k])} <span className="text-sm font-normal text-ink-soft tabular-nums">{n(list.length)}</span>
                      </h2>
                      {filter === "all" && list.length > limit && (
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
                          <Row key={b.id} href={`/book/${b.id}`} lead={<BookCover book={b} size="sm" />}>
                            <p className="font-serif text-lg leading-snug">{b.title}</p>
                            <p className="break-words text-sm text-ink-soft">
                              {b.titleAlt} · {b.author}
                            </p>
                            <Stars value={b.rating} size={12} />
                          </Row>
                        ))}
                      {k === "author" &&
                        results.author.slice(0, limit).map((a) => {
                          const r = authorRating(a);
                          return (
                            <Row key={a.id} href={`/author/${a.id}`} lead={<Avatar name={a.nameAlt} />}>
                              <p className="font-medium">{a.name}</p>
                              <p className="text-sm text-ink-soft">
                                {a.nameAlt} · {n(a.bookIds.length)} {t("books", "বই")}
                                {r.avg > 0 && <> · ★ {n(r.avg)}</>}
                              </p>
                            </Row>
                          );
                        })}
                      {k === "publisher" &&
                        results.publisher.slice(0, limit).map((p) => (
                          <Row
                            key={p.id}
                            href={`/publisher/${p.id}`}
                            lead={
                              <span className="grid size-12 shrink-0 place-items-center rounded-xl font-serif text-xl text-white" style={{ background: p.color }} aria-hidden>
                                {[...p.name][0]}
                              </span>
                            }
                          >
                            <p className="font-medium">{p.name}</p>
                            <p className="text-sm text-ink-soft">
                              {p.nameAlt} · {t(p.stall, n(p.stall.replace(/^Pavilion/, "প্যাভিলিয়ন").replace(/^Stall/, "স্টল")))}
                            </p>
                          </Row>
                        ))}
                      {k === "shelf" &&
                        results.shelf.slice(0, limit).map((s) => (
                          <Row key={s.id} href={shelfHref(s)} lead={<ShelfLead bookIds={s.bookIds} />}>
                            <p className="font-medium">{s.name}</p>
                            <p className="text-sm text-ink-soft">
                              {s.mine ? t("Your shelf", "আপনার শেলফ") : getPerson(s.owner)?.name ?? `@${s.owner}`} · {n(s.bookIds.length)} {t("books", "বই")}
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
                                  @{p.handle} · {tr(p.location)}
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
            </div>
          )}
        </div>
      )}
    </>
  );
}

function Row({ href, lead, children }: { href: string; lead: React.ReactNode; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="-mx-2 flex items-center gap-4 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
        {lead}
        <div className="min-w-0">{children}</div>
      </Link>
    </li>
  );
}

/** Two overlapping covers for a shelf row. */
function ShelfLead({ bookIds }: { bookIds: string[] }) {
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
