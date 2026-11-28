"use client";

import { ArrowUpDown, Check, SearchX, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { Accordion, BackButton, Badge, Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { genreTree } from "@/lib/mock/discovery";
import { books } from "@/lib/mock-data";

const sorts = {
  popular: "Most popular",
  rating: "Highest rated",
  newest: "Newest",
  oldest: "Oldest",
  title: "Title A–Z",
} as const;
type Sort = keyof typeof sorts;
type Lang = "all" | "bn" | "en";

export default function Browse() {
  const [genre, setGenre] = useState<string | null>(null);
  const [subs, setSubs] = useState<Set<string>>(new Set());
  const [lang, setLang] = useState<Lang>("all");
  const [sort, setSort] = useState<Sort>("popular");
  const [sheet, setSheet] = useState<"filter" | "sort" | null>(null);

  const node = genreTree.find((g) => g.id === genre);

  const results = useMemo(() => {
    const allowed = subs.size ? subs : node ? new Set(node.subs.map((s) => s.id)) : null;
    const list = books.filter(
      (b) => (lang === "all" || b.lang === lang) && (!allowed || b.genres.some((g) => allowed.has(g)))
    );
    const cmp: Record<Sort, (a: (typeof books)[number], b: (typeof books)[number]) => number> = {
      popular: (a, b) => b.ratings - a.ratings,
      rating: (a, b) => b.rating - a.rating,
      newest: (a, b) => b.year - a.year,
      oldest: (a, b) => a.year - b.year,
      title: (a, b) => a.titleAlt.localeCompare(b.titleAlt),
    };
    return list.sort(cmp[sort]);
  }, [node, subs, lang, sort]);

  const toggleSub = (id: string) =>
    setSubs((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const activeCount = (genre ? 1 : 0) + subs.size + (lang !== "all" ? 1 : 0);

  return (
    <>
      <BackButton />
      <PageTitle>Browse</PageTitle>

      <Rail as="div" className="gap-2">
        <Chip active={!genre} onClick={() => { setGenre(null); setSubs(new Set()); }}>
          All
        </Chip>
        {genreTree.map((g) => (
          <Chip key={g.id} active={genre === g.id} onClick={() => { setGenre(g.id); setSubs(new Set()); }}>
            {g.label}
          </Chip>
        ))}
      </Rail>

      {node && node.subs.length > 1 && (
        <Rail as="div" className="mt-2 gap-2">
          {node.subs.map((s) => (
            <button
              key={s.id}
              onClick={() => toggleSub(s.id)}
              aria-pressed={subs.has(s.id)}
              className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-xs transition-colors ${
                subs.has(s.id) ? "bg-forest-soft font-semibold text-forest" : "bg-surface-2 text-ink-soft hover:text-ink"
              }`}
            >
              {subs.has(s.id) && <Check size={14} aria-hidden />}
              {s.label}
            </button>
          ))}
        </Rail>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-ink-soft" aria-live="polite">
          {results.length} books
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="px-3" onClick={() => setSheet("filter")}>
            <SlidersHorizontal size={15} aria-hidden /> Filter
            {activeCount > 0 && (
              <Badge tone="solid" className="-mr-1 h-5 px-1.5">
                {activeCount}
              </Badge>
            )}
          </Button>
          <Button variant="outline" size="sm" className="px-3" onClick={() => setSheet("sort")}>
            <ArrowUpDown size={15} aria-hidden /> Sort
          </Button>
        </div>
      </div>

      <ul className="mt-5 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
        {results.map((b) => (
          <li key={b.id}>
            <Link href={`/book/${b.id}`} className="group block rounded-lg">
              <BookCover book={b} fill />
              <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
              <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
              <Stars value={b.rating} size={11} />
            </Link>
          </li>
        ))}
      </ul>
      {results.length === 0 && (
        <EmptyState
          icon={SearchX}
          title="No books match these filters"
          action={
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setGenre(null);
                setSubs(new Set());
                setLang("all");
              }}
            >
              Reset
            </Button>
          }
        />
      )}

      <Sheet open={sheet === "filter"} onClose={() => setSheet(null)} title="Filter">
        <h3 className="mb-2 text-sm font-semibold text-ink-soft">Language</h3>
        <div className="mb-4 grid grid-cols-3 gap-2">
          {(["all", "bn", "en"] as Lang[]).map((l) => (
            <button
              key={l}
              onClick={() => setLang(l)}
              aria-pressed={lang === l}
              className={`h-11 rounded-xl border text-sm transition-colors ${
                lang === l
                  ? "border-forest bg-forest-soft font-semibold text-forest"
                  : "border-line-strong/50 hover:border-line-strong hover:bg-surface-2"
              }`}
            >
              {{ all: "All", bn: "বাংলা", en: "English" }[l]}
            </button>
          ))}
        </div>
        <h3 className="text-sm font-semibold text-ink-soft">Genre</h3>
        <div>
          {genreTree.map((g) => (
            <Accordion
              key={g.id}
              title={g.label}
              defaultOpen={genre === g.id}
              meta={g.subs.filter((s) => subs.has(s.id)).length || undefined}
            >
              <ul className="flex flex-col">
                {g.subs.map((s) => (
                  <li key={s.id}>
                    <button
                      onClick={() => {
                        if (genre !== g.id) {
                          setGenre(g.id);
                          setSubs(new Set([s.id]));
                        } else toggleSub(s.id);
                      }}
                      aria-pressed={genre === g.id && subs.has(s.id)}
                      className={`-mx-2 flex h-11 w-[calc(100%+1rem)] items-center justify-between rounded-xl px-2 text-left transition-colors hover:bg-surface-2 ${
                        genre === g.id && subs.has(s.id) ? "font-semibold text-forest" : "text-ink"
                      }`}
                    >
                      {s.label}
                      {genre === g.id && subs.has(s.id) && <Check size={16} className="text-forest" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            </Accordion>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button
            variant="outline"
            onClick={() => {
              setGenre(null);
              setSubs(new Set());
              setLang("all");
            }}
          >
            Reset
          </Button>
          <Button onClick={() => setSheet(null)}>Show {results.length}</Button>
        </div>
      </Sheet>

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title="Sort by">
        <ul className="flex flex-col gap-1">
          {(Object.keys(sorts) as Sort[]).map((s) => (
            <li key={s}>
              <button
                onClick={() => {
                  setSort(s);
                  setSheet(null);
                }}
                aria-current={sort === s || undefined}
                className={`flex h-12 w-full items-center justify-between rounded-xl px-3 text-left transition-colors hover:bg-surface-2 ${
                  sort === s ? "bg-forest-soft font-semibold text-forest" : ""
                }`}
              >
                {sorts[s]}
                {sort === s && <Check size={18} className="text-forest" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
