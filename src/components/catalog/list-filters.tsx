"use client";

// Filters for full book lists (D-028): /browse and a genre page's "All … books".
// Sort, genres (several, in a sheet), language and period; everything lives in the URL.

import { Check, SlidersHorizontal, X } from "lucide-react";
import { useState } from "react";
import { genreTint } from "@/components/catalog/genre-ui";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Button, Chip, Rail } from "@/components/ui";
import { type CatalogFilters, type CatalogSort } from "@/lib/catalog-params";
import { subjectTitle } from "@/lib/catalog-subjects";
import { GENRES, PERIODS, getGenre } from "@/lib/genres";
import { groupNum } from "@/lib/dates";

const LANGS: { id: string | undefined; label: [string, string] }[] = [
  { id: undefined, label: ["Any language", "সব ভাষা"] },
  { id: "bn", label: ["Bangla", "বাংলা"] },
  { id: "en", label: ["English", "ইংরেজি"] },
];

export function ListFilters({
  filters,
  set,
  clear,
  total,
  genrePicker = true,
}: {
  filters: CatalogFilters;
  set: (patch: Partial<CatalogFilters>) => void;
  /** Clear every filter (keeps the query). */
  clear: () => void;
  /** Matching books, when known. */
  total?: number;
  /** Off on a genre page (the genre is the page). */
  genrePicker?: boolean;
}) {
  const t = useT();
  const num = useNum();
  const [open, setOpen] = useState(false);
  const sort: CatalogSort = filters.sort ?? (filters.q ? "relevance" : "popular");
  const genres = filters.genre ?? [];
  const sorts: { id: CatalogSort; label: [string, string] }[] = [
    ...(filters.q ? [{ id: "relevance" as const, label: ["Best match", "সেরা মিল"] as [string, string] }] : []),
    { id: "popular", label: ["Popular", "জনপ্রিয়"] },
    { id: "newest", label: ["Newest", "নতুন"] },
  ];
  const active = genres.length + (filters.subject ? 1 : 0) + (filters.lang ? 1 : 0) + (filters.period ? 1 : 0);
  const sep = <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />;

  return (
    <div className="mt-3 flex flex-col gap-2">
      <Rail as="div" role="group" label={t("Sort", "সাজান")} className="items-center gap-2 pb-1">
        {sorts.map((s) => (
          <Chip key={s.id} active={sort === s.id} onClick={() => set({ sort: s.id })}>
            {t(...s.label)}
          </Chip>
        ))}
        {sep}
        {genrePicker && (
          <>
            <Chip active={genres.length > 0} onClick={() => setOpen(true)}>
              <SlidersHorizontal size={14} aria-hidden />
              {t("Genre", "ধরন")}
              {genres.length > 0 && <span className="tabular-nums">· {num(genres.length)}</span>}
            </Chip>
            {sep}
          </>
        )}
        {LANGS.map((l) => (
          <Chip key={l.id ?? "any"} active={filters.lang === l.id} onClick={() => set({ lang: l.id })}>
            {t(...l.label)}
          </Chip>
        ))}
        {sep}
        {PERIODS.map((p) => (
          <Chip key={p.id} active={filters.period === p.id} onClick={() => set({ period: filters.period === p.id ? undefined : p.id })}>
            {t(p.en, p.bn)}
          </Chip>
        ))}
      </Rail>

      {(active > 0 || total !== undefined) && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {total !== undefined && (
            <span className="mr-1 tabular-nums text-ink-soft" aria-live="polite">
              {t(`${num(groupNum(total))} ${total === 1 ? "book" : "books"}`, `${num(groupNum(total))}টি বই`)}
            </span>
          )}
          {genrePicker &&
            genres.map((slug) => {
              const g = getGenre(slug);
              return g ? (
                <Chip key={slug} active onClick={() => set({ genre: genres.filter((x) => x !== slug) })}>
                  {t(g.en, g.bn)} <X size={14} aria-label={t("Remove", "সরান")} />
                </Chip>
              ) : null;
            })}
          {filters.subject && (
            <Chip active onClick={() => set({ subject: undefined })}>
              {t(...subjectTitle(filters.subject))} <X size={14} aria-label={t("Remove", "সরান")} />
            </Chip>
          )}
          {active > 1 && (
            <button type="button" onClick={clear} className="min-h-9 rounded-full px-2 font-semibold text-forest underline-offset-4 hover:underline">
              {t("Clear all", "সব মুছুন")}
            </button>
          )}
        </div>
      )}

      {genrePicker && (
        <GenreSheet
          open={open}
          onClose={() => setOpen(false)}
          value={genres}
          onApply={(v) => {
            setOpen(false);
            set({ genre: v.length ? v : undefined });
          }}
        />
      )}
    </div>
  );
}

/** Pick several genres (sub-genres under their parent). Applies on "Show books". */
function GenreSheet({ open, onClose, value, onApply }: { open: boolean; onClose: () => void; value: string[]; onApply: (v: string[]) => void }) {
  const t = useT();
  const [picked, setPicked] = useState<string[]>(value);
  const [shownFor, setShownFor] = useState(open);
  // Start from the URL's genres each time the sheet opens.
  if (open !== shownFor) {
    setShownFor(open);
    if (open) setPicked(value);
  }
  const toggle = (slug: string) => setPicked((p) => (p.includes(slug) ? p.filter((x) => x !== slug) : [...p, slug]));
  return (
    <Sheet open={open} onClose={onClose} title={t("Genres", "ধরন")}>
      <ul className="flex flex-wrap gap-2" aria-label={t("Genres", "ধরন")}>
        {GENRES.map((g) => {
          const on = picked.includes(g.slug);
          const Icon = g.icon;
          return (
            <li key={g.slug}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => toggle(g.slug)}
                className={`inline-flex h-10 items-center gap-1.5 rounded-full border pl-1.5 pr-3 text-sm transition-colors ${
                  on ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface text-ink hover:bg-surface-2"
                } ${g.parent ? "border-dashed" : ""}`}
              >
                <span aria-hidden className="grid size-7 place-items-center rounded-full" style={on ? undefined : genreTint(g)}>
                  {on ? <Check size={14} /> : <Icon size={14} />}
                </span>
                {t(g.en, g.bn)}
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex gap-2">
        <Button variant="outline" className="flex-1" onClick={() => setPicked([])} disabled={picked.length === 0}>
          {t("Clear", "মুছুন")}
        </Button>
        <Button className="flex-1" onClick={() => onApply(picked)}>
          {t("Show books", "বই দেখুন")}
        </Button>
      </div>
    </Sheet>
  );
}
