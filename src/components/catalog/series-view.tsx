"use client";

import { CoverMenu } from "@/components/covers/cover-menu";
import { bookFromHit } from "@/lib/catalog-book";
import { By } from "@/components/names";
import { ChevronDown, Flag, Library, Plus, Search as SearchIcon, X } from "lucide-react";
import Link from "@/components/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { SeriesStack, seriesCount, toLatin, workHref } from "@/components/catalog/parts";
import { OwnTick, ReadTick, SeriesProgress } from "@/components/catalog/series-progress";
import { SeriesHeartLine, SeriesReviews, useSeriesSocial } from "@/components/catalog/series-social";
import { SeriesSuggestForm, type SuggestPreset } from "@/components/catalog/series-suggest";
import { BookCast } from "@/components/characters/rows";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { Sheet } from "@/components/sheet";
import { BackButton, Badge, Button, Card, EmptyState, Tabs } from "@/components/ui";
import { SERIES_KIND_LABEL } from "@/lib/catalog-review";
import { type MagazineAbout, type SetGroup, type Slot, bookTitleInSeries, isGenericSeries, issueYear, largerSection, majorAuthors, publishersOf, seriesName, setGroups, volumeNo, volumeOwnName, withGaps } from "@/lib/catalog-series";
import type { CastPerson } from "@/lib/characters";
import { bookHref } from "@/lib/links";
import { searchSeries } from "@/lib/series-search";
import type { Series, SeriesItem } from "@/server/catalog/db";

const PAGE = 24;
type Tab = "books" | "volumes";

/**
 * /series/<slug>, laid out by kind. Story and list: the books in order and the omnibus volumes, in tabs
 * (the volumes again per publisher when several number their own).
 * Set and parts: volumes named by number ("৫ম খণ্ড"), a tab per publisher when several number their own.
 * Magazine: its issues, newest first, by year.
 * Missing numbers are grey rows that open "Suggest an edit" with the number filled in.
 */
export function SeriesView({ series, staff, cast, people }: { series: Series; staff: boolean; /** Ids of its characters with a page. */ cast: string[]; people: CastPerson[] }) {
  const t = useT();
  const num = useNum();
  const { books, collections } = series;
  const isSet = series.kind === "set" || series.kind === "parts";
  // Opens on the larger list (তিন গোয়েন্দা: its omnibus volumes).
  // ?set=: from the page of a volume, whose set is among the collections.
  const fromSet = useSearchParams().has("set") && collections.length > 0;
  const [tab, setTab] = useState<Tab>(fromSet ? "volumes" : largerSection(books.length, collections.length));
  const [q, setQ] = useState("");
  const social = useSeriesSocial(series.id);
  const [preset, setPreset] = useState<SuggestPreset | null>(null);
  const suggest = (p: SuggestPreset) => guestMay("social") && setPreset(p);
  const add = (n: number) => suggest({ reason: "missing_book", pos: n });
  const all = useMemo(() => [...books, ...collections], [books, collections]);
  const covers = useMemo(
    () =>
      [...all.filter((h) => h.cover_url), ...all.filter((h) => !h.cover_url)]
        .slice(0, 3)
        .map((h) => ({ id: h.work_id, title: h.title, url: h.cover_url })),
    [all],
  );
  const authors = useMemo(
    () =>
      majorAuthors([
        ...books.map((b) => ({ authors: b.authors, is_collection: false })),
        ...collections.map((c) => ({ authors: c.authors, is_collection: true })),
      ]),
    [books, collections],
  );
  const publishers = useMemo(() => publishersOf(all), [all]);
  const both = !isSet && books.length > 0 && collections.length > 0;
  const magazine = series.kind === "magazine";
  const found = useMemo(() => (q.trim() ? searchSeries(all, q) : null), [all, q]);
  const booksTitle = t("Books", "বই");
  const volTitle = t("Volumes & collections", "ভলিউম ও সংকলন");

  return (
    <>
      <BackButton />
      <header className="relative flex items-end gap-4 overflow-hidden pb-2">
        <Kalka className="pointer-events-none absolute -right-2 top-0 h-24 w-18 text-rose opacity-15" />
        {all.length > 0 && <SeriesStack covers={covers} />}
        <div className="relative min-w-0 flex-1">
          <Badge tone="gold">
            <Library size={12} aria-hidden /> {t(...SERIES_KIND_LABEL[series.kind])}
          </Badge>
          <h1 className="mt-1 break-words font-serif text-3xl leading-tight lg:text-4xl">{seriesName(series.title, authors)}</h1>
          {series.title_rom && <p className="text-sm text-ink-soft">{series.title_rom}</p>}
          {authors && !isGenericSeries(series.title) && <p className="mt-0.5 truncate font-medium text-forest">{authors}</p>}
          {!isSet && !magazine && publishers.length === 1 && <p className="truncate text-sm text-ink-soft">{publishers[0]}</p>}
          <p className="mt-1 text-sm text-ink-soft">{magazine ? t(`${num(all.length)} ${all.length === 1 ? "issue" : "issues"}`, `${num(all.length)}টি সংখ্যা`) : isSet ? t(`${num(all.length)} ${all.length === 1 ? "volume" : "volumes"}`, `${num(all.length)}টি খণ্ড`) : seriesCount(t, num, books.length, collections.length)}</p>
          {magazine && series.about && <About about={series.about} />}
        </div>
      </header>

      <SeriesHeartLine id={series.id} social={social} />

      <BookCast ids={cast} people={people} />

      {all.length === 0 && <EmptyState icon={Library} title={t("No books listed yet", "এখনো কোনো বই তালিকায় নেই")} />}

      {all.length > PAGE && <SearchInside value={q} onChange={setQ} found={found?.length ?? null} />}

      {found ? (
        found.length === 0 ? (
          <EmptyState icon={SearchIcon} title={t("Nothing found", "কিছু পাওয়া যায়নি")} />
        ) : magazine ? (
          <Issues key={q} items={found} magazine={series.title} />
        ) : (
          <Found key={q} items={found} volumes={isSet ? null : new Set(collections.map((c) => c.work_id))} series={series.title} />
        )
      ) : magazine ? (
        all.length > 0 && <Issues items={all} magazine={series.title} />
      ) : isSet ? (
        all.length > 0 && <SetVolumes items={all} series={series.title} onAdd={add} />
      ) : both ? (
        <div className="mt-6">
          <Tabs<Tab>
            label={t("Series lists", "সিরিজের তালিকা")}
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "books", label: `${booksTitle} ${num(books.length)}` },
              { id: "volumes", label: `${volTitle} ${num(collections.length)}` },
            ]}
          />
          <div role="tabpanel" aria-label={tab === "books" ? booksTitle : volTitle}>
            {tab === "books" ? (
              <>
                <SeriesProgress items={books} series={series.title} set={false} />
                <BookList items={books} series={series.title} onAdd={add} />
              </>
            ) : (
              <Collections items={collections} series={series.title} onAdd={add} />
            )}
          </div>
        </div>
      ) : books.length > 0 ? (
        <Section id="s-books" title={booksTitle} count={books.length}>
          <SeriesProgress items={books} series={series.title} set={false} />
          <BookList items={books} series={series.title} onAdd={add} />
        </Section>
      ) : (
        collections.length > 0 && (
          <Section id="s-vol" title={volTitle} count={collections.length}>
            <Collections items={collections} series={series.title} onAdd={add} />
          </Section>
        )
      )}

      <SeriesReviews id={series.id} social={social} />

      <div className="mt-10 border-t border-line pt-4">
        <Button variant="ghost" size="sm" className="text-ink-soft" onClick={() => suggest({})}>
          <Flag size={16} aria-hidden /> {t("Suggest an edit", "সংশোধনের প্রস্তাব")}
        </Button>
      </div>
      <Sheet open={!!preset} onClose={() => setPreset(null)} title={t("Suggest an edit", "সংশোধনের প্রস্তাব")}>
        {preset && <SeriesSuggestForm series={series} staff={staff} preset={preset} onDone={() => setPreset(null)} />}
      </Sheet>
    </>
  );
}

/** Search box of a long series: title in either script, a number, or a story inside a volume. */
function SearchInside({ value, onChange, found }: { value: string; onChange: (v: string) => void; found: number | null }) {
  const t = useT();
  const num = useNum();
  return (
    <div role="search" className="relative mt-6">
      <SearchIcon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        enterKeyHint="search"
        placeholder={t("Title or number", "নাম বা নম্বর")}
        aria-label={t("Search this series", "এই সিরিজে খুঁজুন")}
        className="h-11 w-full rounded-full border border-line-strong/50 bg-surface pl-11 pr-24 shadow-xs outline-none placeholder:text-ink-soft/70 hover:border-line-strong [&::-webkit-search-cancel-button]:hidden"
      />
      <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center gap-1 text-sm text-ink-soft">
        <span aria-live="polite">{found != null && num(found)}</span>
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={t("Clear search", "মুছুন")}
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
          >
            <X size={16} aria-hidden />
          </button>
        )}
      </span>
    </div>
  );
}

/** Search results: books and volumes in one list. volumes: the ids shown as volumes, null for all. */
function Found({ items, volumes, series }: { items: SeriesItem[]; volumes: Set<string> | null; series: string }) {
  const { shown, left, more } = usePaged(items);
  return (
    <div className="mt-4">
      <Card className="px-4">
        <ol className="divide-y divide-line">
          {shown.map((h) => (!volumes || volumes.has(h.work_id) ? <VolumeRow key={h.work_id} h={h} series={series} /> : <BookRow key={h.work_id} h={h} series={series} />))}
        </ol>
      </Card>
      <MoreButton left={left} onClick={more} />
    </div>
  );
}

const FREQUENCY: Record<NonNullable<MagazineAbout["frequency"]>, [string, string]> = {
  weekly: ["Weekly", "সাপ্তাহিক"],
  fortnightly: ["Fortnightly", "পাক্ষিক"],
  monthly: ["Monthly", "মাসিক"],
  bimonthly: ["Every two months", "দ্বিমাসিক"],
  quarterly: ["Quarterly", "ত্রৈমাসিক"],
  "half-yearly": ["Twice a year", "ষাণ্মাসিক"],
  yearly: ["Yearly", "বার্ষিক"],
  irregular: ["Irregular", "অনিয়মিত"],
};

/** "Monthly · বাংলা একাডেমি · since 1972" */
function About({ about }: { about: MagazineAbout }) {
  const t = useT();
  const num = useNum();
  const { founded: a, ended: b } = about;
  const years = a && b ? `${num(a)}–${num(b)}` : a ? t(`since ${a}`, `${num(a)} থেকে`) : null;
  const line = [about.frequency && t(...FREQUENCY[about.frequency]), about.publisher, years].filter(Boolean).join(" · ");
  return line ? <p className="text-sm text-ink-soft">{line}</p> : null;
}

/** A magazine's issues, newest first: covers under the year each came out, undated ones last. */
function Issues({ items, magazine }: { items: SeriesItem[]; magazine: string }) {
  const t = useT();
  const num = useNum();
  const ordered = useMemo(() => [...items].sort((a, b) => (b.sort_key ?? -1) - (a.sort_key ?? -1)), [items]);
  const { shown, left, more } = usePaged(ordered);
  const years = [...new Set(shown.map((h) => issueYear(h.sort_key)))];
  return (
    <div className="mt-6">
      {years.map((y) => (
        <section key={y ?? 0} className="mb-6" aria-label={y ? num(y) : t("Other issues", "অন্যান্য সংখ্যা")}>
          {(y || years.length > 1) && <h2 className="mb-3 font-display text-lg font-semibold tracking-tight">{y ? num(y) : t("Other issues", "অন্যান্য সংখ্যা")}</h2>}
          <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 lg:grid-cols-6">
            {shown.filter((h) => issueYear(h.sort_key) === y).map((h) => (
              <li key={h.work_id}>
                <CoverMenu book={bookFromHit(h)}>
                <Link href={workHref(h)} className="group flex flex-col items-center gap-2 text-center">
                  <CatalogCover id={h.work_id} title={h.title} author={magazine} url={h.cover_url} fill />
                  <span className="line-clamp-2 text-sm leading-tight group-hover:text-forest">{h.position ?? h.title}</span>
                </Link>
                </CoverMenu>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <MoreButton left={left} onClick={more} />
    </div>
  );
}

type OnAdd = (n: number) => void;

/** A set's volumes, one publisher's set at a time. A single set has its tab too: it says who published it. */
function SetVolumes({ items, series, onAdd }: { items: SeriesItem[]; series: string; onAdd: OnAdd }) {
  const t = useT();
  const num = useNum();
  const groups = useMemo(() => setGroups(items), [items]);
  const [key, setKey] = useState(useSearchParams().get("set") ?? groups[0].key); // ?set=: from a volume's own page
  const label = (g: SetGroup<SeriesItem>) => {
    if (g.name || groups.length > 1) return [g.name ?? t("Others", "অন্যান্য"), g.tag].filter(Boolean).join(" · ");
    const [a, b, ...rest] = publishersOf(g.items); // one set, its publisher changed over the years
    return [a, b].filter(Boolean).join(" · ") + (rest.length ? ` +${num(rest.length)}` : "");
  };
  const shown = groups.find((g) => g.key === key) ?? groups[0];
  const tabs = label(shown) !== "";
  return (
    <div className="mt-6">
      {tabs && (
        <Tabs
          label={t("Publishers", "প্রকাশক")}
          value={shown.key}
          onChange={setKey}
          tabs={groups.map((g) => ({ id: g.key, label: `${label(g)} ${num(g.items.length)}` }))}
        />
      )}
      <div role={tabs ? "tabpanel" : undefined} aria-label={tabs ? label(shown) : undefined}>
        <SeriesProgress key={`p-${shown.key}`} items={shown.items} series={series} set />
        <VolumeList key={shown.key} items={shown.items} series={series} onAdd={onAdd} />
      </div>
    </div>
  );
}

/** A story series' omnibus volumes: a tab per publisher when several number their own (কাকাবাবু সমগ্র), else one list. */
function Collections({ items, series, onAdd }: { items: SeriesItem[]; series: string; onAdd: OnAdd }) {
  if (items.some((h) => h.set_publisher)) return <SetVolumes items={items} series={series} onAdd={onAdd} />;
  return (
    <>
      <SeriesProgress items={items} series={series} set={false} />
      <VolumeList items={items} series={series} onAdd={onAdd} />
    </>
  );
}

/** Numbers with no book here: one row for a run of them. */
function GapRow({ gap: [a, b], onAdd }: { gap: [number, number]; onAdd: OnAdd }) {
  const t = useT();
  const num = useNum();
  const range = a === b ? num(a) : `${num(a)}–${num(b)}`;
  return (
    <li className="flex min-h-14 items-center gap-3 py-2 text-ink-soft">
      <span className="grid h-10 min-w-10 shrink-0 place-items-center rounded-full border border-dashed border-line-strong px-2 font-display text-sm tabular-nums">{range}</span>
      <span className="min-w-0 flex-1 text-sm">{t("Not listed yet", "এখনো তালিকায় নেই")}</span>
      <Button variant="ghost" size="sm" onClick={() => onAdd(a)} aria-label={t(`Add this book: ${range}`, `বইটি যোগ করুন: ${range}`)}>
        <Plus size={16} aria-hidden /> {t("Add this book", "বইটি যোগ করুন")}
      </Button>
    </li>
  );
}

const slotKey = (s: Slot<SeriesItem>) => ("gap" in s ? `gap-${s.gap[0]}` : s.h.work_id);

function Section({ id, title, count, children }: { id: string; title: string; count: number; children: React.ReactNode }) {
  const num = useNum();
  return (
    <section aria-labelledby={id} className="mt-8">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id={id} className="font-display text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <span className="text-sm text-ink-soft">{num(count)}</span>
      </div>
      {children}
    </section>
  );
}

/** First PAGE items, then "Show more" in steps. */
function usePaged<T>(items: T[]) {
  const [n, setN] = useState(PAGE);
  return { shown: items.slice(0, n), left: Math.max(items.length - n, 0), more: () => setN(n + PAGE) };
}

function MoreButton({ left, onClick }: { left: number; onClick: () => void }) {
  const t = useT();
  const num = useNum();
  if (left <= 0) return null;
  return (
    <div className="mt-2 flex justify-center">
      <Button variant="ghost" size="sm" onClick={onClick}>
        {t(`Show more (${num(left)})`, `আরও দেখুন (${num(left)})`)}
        <ChevronDown size={16} aria-hidden />
      </Button>
    </div>
  );
}

/** Books in series order; those without a number come last under their own label. */
function BookList({ items, series, onAdd }: { items: SeriesItem[]; series: string; onAdd: OnAdd }) {
  const t = useT();
  const slots = useMemo(() => withGaps(items, false), [items]);
  const { shown, left, more } = usePaged(slots);
  const firstLoose = shown.find((s) => "h" in s && !s.h.position);
  const numbered = items.some((h) => h.position);
  return (
    <>
      <Card className="px-4">
        <ol className="divide-y divide-line">
          {shown.map((s) =>
            "gap" in s ? (
              <GapRow key={slotKey(s)} gap={s.gap} onAdd={onAdd} />
            ) : (
              <BookRow key={slotKey(s)} h={s.h} series={series} label={s === firstLoose && numbered ? t("Not numbered", "ক্রমহীন") : undefined} />
            ),
          )}
        </ol>
      </Card>
      <MoreButton left={left} onClick={more} />
    </>
  );
}

/** "#3" → "৩" badge; text positions ("১ম পর্ব") shown small. */
function NumberBadge({ position }: { position: string | null }) {
  const num = useNum();
  if (!position) return <span className="w-10 shrink-0 text-center text-ink-soft" aria-hidden>–</span>;
  const short = /^[\d০-৯][\d০-৯.–\-/]*$/.test(position);
  return (
    <span
      className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-forest-soft text-center font-display font-semibold leading-tight tabular-nums text-forest ${
        short ? "text-sm" : "text-2xs"
      }`}
    >
      {short ? num(toLatin(position)) : position}
    </span>
  );
}

function BookRow({ h, series, label }: { h: SeriesItem; series: string; label?: string }) {
  const t = useT();
  const num = useNum();
  return (
    <li>
      {label && <p className="pt-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>}
      <CoverMenu book={bookFromHit(h)} layout="row">
      <Link href={workHref(h)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
        <NumberBadge position={h.position} />
        <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-serif leading-snug">{bookTitleInSeries(h.title, series)}</p>
          <p className="truncate text-sm text-forest"><By b={h} /></p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            {h.year ? <span>{num(h.year)}</span> : null}
            {h.kind === "part" && <Badge>{t("Volume", "খণ্ড")}</Badge>}
            <ReadTick id={h.work_id} />
          </p>
        </div>
      </Link>
      </CoverMenu>
    </li>
  );
}

function VolumeList({ items, series, onAdd }: { items: SeriesItem[]; series: string; onAdd: OnAdd }) {
  const slots = useMemo(() => withGaps(items, true), [items]);
  const { shown, left, more } = usePaged(slots);
  return (
    <>
      <Card className="px-4">
        <ol className="divide-y divide-line">
          {shown.map((s) => ("gap" in s ? <GapRow key={slotKey(s)} gap={s.gap} onAdd={onAdd} /> : <VolumeRow key={slotKey(s)} h={s.h} series={series} />))}
        </ol>
      </Card>
      <MoreButton left={left} onClick={more} />
    </>
  );
}

/** A volume: its number as the name ("৫ম খণ্ড"), what else its title says below; contents open below that. */
function VolumeRow({ h, series }: { h: SeriesItem; series: string }) {
  const t = useT();
  const num = useNum();
  const n = volumeNo(h, true);
  const half = /[\d০-৯]+\/[\d০-৯]+/.exec(h.position ?? "")?.[0]; // "ভলিউম ২/১": volume 2 came out as two books
  const vol = half ? t(`Volume ${toLatin(half)}`, h.position ?? "") : n != null && h.position ? t(`Volume ${n}`, /^[\d০-৯.]+$/.test(h.position) ? `খণ্ড ${num(n)}` : h.position) : null;
  const own = vol ? volumeOwnName(h.title, series) : null;
  const [open, setOpen] = useState(false);
  const contents = h.contents ?? [];
  const id = `vol-${h.work_id}`;
  return (
    <li className="py-1">
      <div className="flex items-center gap-2">
        <Link href={workHref(h)} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
          <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="font-serif leading-snug">{vol ?? h.title}</p>
            {own && <p className="truncate text-sm text-ink-soft">{own}</p>}
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
              {h.year ? <span>{num(h.year)}</span> : null}
              <ReadTick id={h.work_id} />
            </p>
          </div>
        </Link>
        <OwnTick id={h.work_id} name={vol ?? h.title} />
        {contents.length > 0 && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen(!open)}
            className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full px-3 text-sm text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            {t(`${num(contents.length)} inside`, `${num(contents.length)}টি`)}
            <ChevronDown size={16} aria-hidden className={`chev transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>
      {open && (
        <ol id={id} className="mb-2 ml-16 list-decimal space-y-1 pl-5 text-sm text-ink-soft marker:text-ink-soft">
          {contents.map((c, i) => (
            <li key={i}>
              {c.key ? (
                <Link href={bookHref(c.key)} className="font-serif text-forest underline-offset-4 hover:underline">
                  {c.title}
                </Link>
              ) : (
                <span className="font-serif text-ink">{c.title}</span>
              )}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
