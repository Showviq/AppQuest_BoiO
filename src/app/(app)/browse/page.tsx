"use client";

import { ArrowUpDown, Check, SearchX, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { Accordion, BackButton, Badge, Button, Chip, EmptyState, PageTitle, Rail } from "@/components/ui";
import { genreTree } from "@/lib/mock/discovery";
import { books } from "@/lib/mock-data";
import { useTerm } from "@/lib/i18n-terms";

const sorts = {
  popular: ["Most popular", "সবচেয়ে জনপ্রিয়"],
  rating: ["Highest rated", "সর্বোচ্চ রেটিং"],
  newest: ["Newest", "নতুন আগে"],
  oldest: ["Oldest", "পুরোনো আগে"],
  title: ["Title A–Z", "নাম (A–Z)"],
} as const;
type Sort = keyof typeof sorts;
type Lang = "all" | "bn" | "en";

export default function Browse() {
  const t = useT();
  const n = useNum();
  const term = useTerm();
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
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const activeCount = (genre ? 1 : 0) + subs.size + (lang !== "all" ? 1 : 0);

  return (
    <>
      <BackButton />
      <PageTitle>{t("Browse", "ব্রাউজ")}</PageTitle>

      <Rail as="div" className="gap-2">
        <Chip active={!genre} onClick={() => { setGenre(null); setSubs(new Set()); }}>
          {t("All", "সব")}
        </Chip>
        {genreTree.map((g) => (
          <Chip key={g.id} active={genre === g.id} onClick={() => { setGenre(g.id); setSubs(new Set()); }}>
            {term(g.label)}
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
              {term(s.label)}
            </button>
          ))}
        </Rail>
      )}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="text-ink-soft" aria-live="polite">
          {n(results.length)} {t("books", "বই")}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="px-3" onClick={() => setSheet("filter")}>
            <SlidersHorizontal size={15} aria-hidden /> {t("Filter", "ফিল্টার")}
            {activeCount > 0 && (
              <Badge tone="solid" className="-mr-1 h-5 px-1.5">
                {n(activeCount)}
              </Badge>
            )}
          </Button>
          <Button variant="outline" size="sm" className="px-3" onClick={() => setSheet("sort")}>
            <ArrowUpDown size={15} aria-hidden /> {t("Sort", "সাজান")}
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
          title={t("No books match these filters", "এই ফিল্টারে কোনো বই নেই")}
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
              {t("Reset", "রিসেট")}
            </Button>
          }
        />
      )}

      <Sheet open={sheet === "filter"} onClose={() => setSheet(null)} title={t("Filter", "ফিল্টার")}>
        <h3 className="mb-2 text-sm font-semibold text-ink-soft">{t("Language", "ভাষা")}</h3>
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
              {{ all: t("All", "সব"), bn: "বাংলা", en: "English" }[l]}
            </button>
          ))}
        </div>
        <h3 className="text-sm font-semibold text-ink-soft">{t("Genre", "ধরন")}</h3>
        <div>
          {genreTree.map((g) => (
            <Accordion
              key={g.id}
              title={term(g.label)}
              defaultOpen={genre === g.id}
              meta={n(g.subs.filter((s) => subs.has(s.id)).length || "") || undefined}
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
                      {term(s.label)}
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
            {t("Reset", "রিসেট")}
          </Button>
          <Button onClick={() => setSheet(null)}>{t(`Show ${results.length}`, `${n(results.length)}টি দেখুন`)}</Button>
        </div>
      </Sheet>

      <Sheet open={sheet === "sort"} onClose={() => setSheet(null)} title={t("Sort by", "সাজানোর ধরন")}>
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
                {t(sorts[s][0], sorts[s][1])}
                {sort === s && <Check size={18} className="text-forest" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
