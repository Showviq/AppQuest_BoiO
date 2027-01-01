"use client";

import { topicHref } from "@/lib/topic-ref";
import type { Topic } from "@/lib/topics";
import { shelvesOf } from "@/components/social/use-items";
import type { ActivityPage } from "@/lib/activity";
import type { PublicShelf } from "@/lib/reader-data";
import { useNames, Title } from "@/components/names";
import { BadgeCheck, BookHeart, Feather, Search as SearchIcon, X } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { entityHref } from "@/components/catalog/entity-directory";
import { KindBadges, SeriesStack, seriesCount, workHref } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { Badge, Spinner } from "@/components/ui";
import { pieceHref, seriesHref } from "@/lib/links";
import { PIECE_KIND } from "@/components/catalog/piece-ui";
import { GenreIcon } from "@/components/catalog/genre-ui";
import { genreHref, matchGenres } from "@/lib/genres";
import type { PieceHit, SeriesHit, WorkHit } from "@/server/catalog/db";
import type { EntityHit } from "@/server/catalog/entities";

/**
 * Book search with suggestions as you type (/api/catalog/suggest): genres whose name matches first
 * (D-028, matched here: no request), then a series the query names, books, a weaker series match,
 * then authors, poems and stories, and publishers (grouped).
 * Enter searches the full list; arrow keys pick a suggestion.
 */
export function CatalogSearchBox({
  defaultValue = "",
  onSearch,
  autoFocus = false,
  large = false,
}: {
  defaultValue?: string;
  /** Defaults to opening /browse?q=… */
  onSearch?: (q: string) => void;
  autoFocus?: boolean;
  large?: boolean;
}) {
  const t = useT();
  const names = useNames();
  const num = useNum();
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(defaultValue);
  const [hits, setHits] = useState<WorkHit[]>([]);
  const [series, setSeries] = useState<SeriesHit[]>([]);
  const [people, setPeople] = useState<EntityHit[]>([]);
  const [pubs, setPubs] = useState<EntityHit[]>([]);
  const [pieces, setPieces] = useState<PieceHit[]>([]);
  const [shelves, setShelves] = useState<PublicShelf[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  // The list of topics is long: fetched when somebody starts to search, not with every page that has the box.
  const [matchTopics, setMatchTopics] = useState<((q: string) => Topic[]) | null>(null);
  const searching = open || q !== defaultValue;
  useEffect(() => {
    if (searching) void import("@/lib/topics").then((m) => setMatchTopics(() => m.matchTopics)).catch(() => {});
  }, [searching]);

  useEffect(() => setQ(defaultValue), [defaultValue]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      setSeries([]);
      setPeople([]);
      setPubs([]);
      setPieces([]);
      setShelves([]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      // Readers' shelves come on their own: who may see them depends on who asks, so they are not in the shared answer.
      void fetch(`/api/shelves?limit=2&q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<ActivityPage>) : null))
        .then((p) => setShelves(shelvesOf(p?.items ?? [])))
        .catch(() => {});
      try {
        const res = await fetch(`/api/catalog/suggest?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        const data = (await res.json()) as {
          hits: WorkHit[];
          series?: SeriesHit[];
          authors?: EntityHit[];
          publishers?: EntityHit[];
          pieces?: PieceHit[];
        };
        setHits(data.hits ?? []);
        setSeries(data.series ?? []);
        setPeople(data.authors ?? []);
        setPubs(data.publishers ?? []);
        setPieces(data.pieces ?? []);
        setActive(-1);
      } catch {
        // aborted or offline: keep the previous suggestions
      } finally {
        if (!ctl.signal.aborted) setBusy(false);
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      ctl.abort();
    };
  }, [q]);

  const search = (term: string) => {
    const v = term.trim();
    setOpen(false);
    input.current?.blur();
    if (onSearch) onSearch(v);
    else router.push(v ? `/browse?q=${encodeURIComponent(v)}` : "/browse");
  };

  // One list for arrow keys: genres, strong series, books, then one weak series.
  const genres = matchGenres(q);
  const topics = matchTopics?.(q) ?? [];
  const g0 = genres.length + topics.length;
  const top = series.filter((x) => x.strong).slice(0, 2);
  const below = series.filter((x) => !x.strong).slice(0, 1);
  const options = [
    ...genres.map((g) => ({ key: `g-${g.slug}`, href: genreHref(g.slug) })),
    ...topics.map((x) => ({ key: `t-${x.slug}`, href: topicHref(x.slug) })),
    ...top.map((x) => ({ key: `s-${x.id}`, href: seriesHref(x.slug ?? x.id) })),
    ...hits.map((h) => ({ key: h.work_id, href: workHref(h) })),
    ...below.map((x) => ({ key: `s-${x.id}`, href: seriesHref(x.slug ?? x.id) })),
    ...people.map((x) => ({ key: `a-${x.id}`, href: entityHref("person", x) })),
    ...pieces.map((x) => ({ key: `w-${x.id}`, href: pieceHref(x.slug ?? x.id) })),
    ...pubs.map((x) => ({ key: `p-${x.id}`, href: entityHref("publisher", x) })),
    ...shelves.map((x) => ({ key: `l-${x.id}`, href: `/shelf/${x.id}` })),
  ];
  const groupHead = (label: string) => (
    <li role="presentation" className="border-t border-line px-4 pb-1 pt-2 font-display text-2xs font-semibold uppercase tracking-wider text-ink-soft">
      {label}
    </li>
  );
  const entityRow = (kind: "person" | "publisher", x: EntityHit, i: number) => (
    <li key={`${kind}-${x.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
      <Link
        href={entityHref(kind, x)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(false)}
        className={`flex min-h-11 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
      >
        <span aria-hidden className={`grid size-8 shrink-0 place-items-center bg-forest-soft font-serif text-forest ${kind === "person" ? "rounded-full" : "rounded-lg"}`}>
          {[...x.name][0]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 truncate font-serif">
            {kind === "person" ? names.name(x) : x.name}
            {x.verified && <BadgeCheck size={14} className="shrink-0 text-forest" aria-label={t("Verified", "যাচাইকৃত")} />}
          </span>
          <span className="block truncate text-xs text-ink-soft">
            {[kind === "person" ? names.pair(x)[1] : x.alt, `${num(x.works)} ${t("books", "বই")}`].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
    </li>
  );
  const seriesRow = (x: SeriesHit, i: number) => (
    <li key={`s-${x.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
      <Link
        href={seriesHref(x.slug ?? x.id)}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen(false)}
        className={`flex min-h-12 items-center gap-3 px-4 py-2 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
      >
        <SeriesStack covers={x.covers} size="sm" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif">{x.title}</span>
          <span className="block truncate text-xs text-ink-soft">
            {[names.by(x), seriesCount(t, num, x.books, x.collections)].filter(Boolean).join(" · ")}
          </span>
        </span>
        <Badge tone="gold">{t("Series", "সিরিজ")}</Badge>
      </Link>
    </li>
  );
  const show = open && q.trim().length >= 2 && options.length > 0;
  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  return (
    <form
      role="search"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        if (show && active >= 0 && options[active]) go(options[active].href);
        else search(q);
      }}
    >
      <SearchIcon
        size={large ? 20 : 18}
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 ${large ? "left-5 text-forest" : "left-4 text-ink-soft"}`}
        aria-hidden
      />
      <input
        ref={input}
        type="search"
        value={q}
        autoFocus={autoFocus}
        enterKeyHint="search"
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => (a + 1) % options.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => (a <= 0 ? options.length - 1 : a - 1));
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        placeholder={t("Books, authors, poems, ISBN", "বই, লেখক, কবিতা, ISBN")}
        aria-label={t("Search books, authors, poems and publishers", "বই, লেখক, কবিতা ও প্রকাশক খুঁজুন")}
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && active >= 0 ? `${listId}-${active}` : undefined}
        className={`w-full rounded-full border border-line-strong/50 bg-surface pr-12 text-base shadow-xs outline-none transition-[border-color,box-shadow] placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden ${
          large ? "h-14 pl-13" : "h-12 pl-11"
        }`}
      />
      <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center">
        {busy && <Spinner size={16} className="mr-1 text-ink-soft" />}
        {q && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setQ("");
              setHits([]);
              input.current?.focus();
            }}
            aria-label={t("Clear search", "মুছুন")}
            className="grid size-10 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </span>

      {show && (
        <ul
          id={listId}
          role="listbox"
          aria-label={t("Suggestions", "পরামর্শ")}
          className={`absolute inset-x-0 z-30 overflow-hidden rounded-2xl border border-line bg-surface shadow-xl ${large ? "top-16" : "top-14"}`}
        >
          {g0 > 0 && (
            <li role="presentation" className="px-4 pb-1 pt-2 font-display text-2xs font-semibold uppercase tracking-wider text-ink-soft">
              {topics.length ? t("Genres and topics", "ধরন ও বিষয়") : t("Genres", "ধরন")}
            </li>
          )}
          {[...genres.map((g) => ({ g, href: genreHref(g.slug) })), ...topics.map((g) => ({ g, href: topicHref(g.slug) }))].map(({ g, href }, i) => (
            <li key={href} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={href}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen(false)}
                className={`flex min-h-11 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
              >
                <GenreIcon g={g} className="size-8 rounded-lg" size={16} />
                <span className="min-w-0 flex-1 truncate font-medium">{t(g.en, g.bn)}</span>
              </Link>
            </li>
          ))}
          {g0 > 0 && (top.length > 0 || hits.length > 0) && groupHead(t("Books", "বই"))}
          {top.map((x, i) => seriesRow(x, g0 + i))}
          {hits.map((h, j) => {
            const i = g0 + top.length + j;
            return (
            <li key={h.work_id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={workHref(h)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen(false)}
                className={`flex min-h-12 items-center gap-3 px-4 py-2 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
              >
                <span className="w-8 shrink-0">
                  <CatalogCover id={h.work_id} title={names.title(h)} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} size="sm" fill />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif"><Title b={h} /></span>
                  <span className="block truncate text-xs text-ink-soft">{[h.title_rom !== names.title(h) && h.title_rom, names.by(h)].filter(Boolean).join(" · ")}</span>
                </span>
                <KindBadges h={h} />
              </Link>
            </li>
            );
          })}
          {below.map((x, j) => seriesRow(x, g0 + top.length + hits.length + j))}
          {people.length > 0 && groupHead(t("Authors", "লেখক"))}
          {people.map((x, j) => entityRow("person", x, g0 + top.length + hits.length + below.length + j))}
          {pieces.length > 0 && groupHead(t("Poems and stories", "কবিতা ও গল্প"))}
          {pieces.map((x, j) => {
            const i = g0 + top.length + hits.length + below.length + people.length + j;
            return (
              <li key={`w-${x.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={pieceHref(x.slug ?? x.id)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-11 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
                >
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-marigold/15 text-marigold">
                    <Feather size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-serif">{x.title}</span>
                    <span className="block truncate text-xs text-ink-soft">{[names.name(x.author), t(...PIECE_KIND[x.kind])].join(" · ")}</span>
                  </span>
                </Link>
              </li>
            );
          })}
          {pubs.length > 0 && groupHead(t("Publishers", "প্রকাশক"))}
          {pubs.map((x, j) => entityRow("publisher", x, g0 + top.length + hits.length + below.length + people.length + pieces.length + j))}
          {shelves.length > 0 && groupHead(t("Shelves", "শেলফ"))}
          {shelves.map((x, j) => {
            const i = options.length - shelves.length + j;
            return (
              <li key={`l-${x.id}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
                <Link
                  href={`/shelf/${x.id}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => setOpen(false)}
                  className={`flex min-h-11 items-center gap-3 px-4 py-1.5 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
                >
                  <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-forest-soft text-forest">
                    <BookHeart size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{x.name}</span>
                    <span className="block truncate text-xs text-ink-soft">
                      {num(x.bookIds.length)} {t("books", "বই")}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
          <li role="option" aria-selected={false}>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => search(q)}
              className="flex min-h-12 w-full items-center gap-3 border-t border-line px-4 py-2 text-left text-sm font-medium text-forest hover:bg-surface-2"
            >
              <SearchIcon size={16} aria-hidden /> <span className="truncate">{t(`All results for “${q.trim()}”`, `“${q.trim()}”-এর সব ফল`)}</span>
            </button>
          </li>
        </ul>
      )}
    </form>
  );
}
