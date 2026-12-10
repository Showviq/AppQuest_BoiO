"use client";

import { Search as SearchIcon, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { KindBadges, SeriesStack, seriesCount, workHref } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { Badge, Spinner } from "@/components/ui";
import { seriesHref } from "@/lib/links";
import type { SeriesHit, WorkHit } from "@/server/catalog/db";

/**
 * Book search with suggestions as you type (/api/catalog/suggest): a series the query names first,
 * then books, then a weaker series match.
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
  const num = useNum();
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState(defaultValue);
  const [hits, setHits] = useState<WorkHit[]>([]);
  const [series, setSeries] = useState<SeriesHit[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setQ(defaultValue), [defaultValue]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      setSeries([]);
      return;
    }
    const ctl = new AbortController();
    const timer = setTimeout(async () => {
      setBusy(true);
      try {
        const res = await fetch(`/api/catalog/suggest?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        const data = (await res.json()) as { hits: WorkHit[]; series?: SeriesHit[] };
        setHits(data.hits ?? []);
        setSeries(data.series ?? []);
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

  // One list for arrow keys: strong series, books, then one weak series.
  const top = series.filter((x) => x.strong).slice(0, 2);
  const below = series.filter((x) => !x.strong).slice(0, 1);
  const options = [
    ...top.map((x) => ({ key: `s-${x.id}`, href: seriesHref(x.slug ?? x.id) })),
    ...hits.map((h) => ({ key: h.work_id, href: workHref(h) })),
    ...below.map((x) => ({ key: `s-${x.id}`, href: seriesHref(x.slug ?? x.id) })),
  ];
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
            {[x.authors, seriesCount(t, num, x.books, x.collections)].filter(Boolean).join(" · ")}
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
        placeholder={t("Title, author, Banglish or ISBN", "নাম, লেখক, বাংলিশ বা ISBN")}
        aria-label={t("Search books", "বই খুঁজুন")}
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
          {top.map((x, i) => seriesRow(x, i))}
          {hits.map((h, j) => {
            const i = top.length + j;
            return (
            <li key={h.work_id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link
                href={workHref(h)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setOpen(false)}
                className={`flex min-h-12 items-center gap-3 px-4 py-2 transition-colors hover:bg-surface-2 ${i === active ? "bg-surface-2" : ""}`}
              >
                <span className="w-8 shrink-0">
                  <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} url={h.cover_url} size="sm" fill />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif">{h.title}</span>
                  <span className="block truncate text-xs text-ink-soft">{h.authors ?? h.title_rom ?? ""}</span>
                </span>
                <KindBadges h={h} />
              </Link>
            </li>
            );
          })}
          {below.map((x, j) => seriesRow(x, top.length + hits.length + j))}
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
