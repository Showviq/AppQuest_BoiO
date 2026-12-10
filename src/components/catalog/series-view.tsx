"use client";

import { ChevronDown, Library } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { SeriesStack, seriesCount, toLatin, useVolumeLabel, workHref } from "@/components/catalog/parts";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { BackButton, Badge, Button, Card, EmptyState, Tabs } from "@/components/ui";
import { largerSection, majorAuthors } from "@/lib/catalog-series";
import { bookHref } from "@/lib/links";
import type { Series, SeriesItem } from "@/server/catalog/db";

const PAGE = 24;
type Tab = "books" | "volumes";

/**
 * /series/<slug>: header with counts, then two lists: the books in order (number badges,
 * unnumbered ones last) and the volumes / collections (each with what it holds, collapsed).
 * Tabs when the series has both; long lists grow with "Show more".
 */
export function SeriesView({ series }: { series: Series }) {
  const t = useT();
  const num = useNum();
  const { books, collections } = series;
  // Opens on the larger list (তিন গোয়েন্দা: its omnibus volumes).
  const [tab, setTab] = useState<Tab>(largerSection(books.length, collections.length));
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
  const both = books.length > 0 && collections.length > 0;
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
            <Library size={12} aria-hidden /> {t("Series", "সিরিজ")}
          </Badge>
          <h1 className="mt-1 break-words font-serif text-3xl leading-tight lg:text-4xl">{series.title}</h1>
          {series.title_rom && <p className="text-sm text-ink-soft">{series.title_rom}</p>}
          {authors && <p className="mt-0.5 truncate font-medium text-forest">{authors}</p>}
          <p className="mt-1 text-sm text-ink-soft">{seriesCount(t, num, books.length, collections.length)}</p>
        </div>
      </header>

      {all.length === 0 && <EmptyState icon={Library} title={t("No books listed yet", "এখনো কোনো বই তালিকায় নেই")} />}

      {both ? (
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
            {tab === "books" ? <BookList items={books} /> : <VolumeList items={collections} />}
          </div>
        </div>
      ) : books.length > 0 ? (
        <Section id="s-books" title={booksTitle} count={books.length}>
          <BookList items={books} />
        </Section>
      ) : (
        collections.length > 0 && (
          <Section id="s-vol" title={volTitle} count={collections.length}>
            <VolumeList items={collections} />
          </Section>
        )
      )}
    </>
  );
}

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
function BookList({ items }: { items: SeriesItem[] }) {
  const t = useT();
  const numbered = items.filter((h) => h.position);
  const loose = items.filter((h) => !h.position);
  const { shown, left, more } = usePaged([...numbered, ...loose]);
  const firstLoose = shown.find((h) => !h.position);
  return (
    <>
      <Card className="px-4">
        <ol className="divide-y divide-line">
          {shown.map((h) => (
            <BookRow key={h.work_id} h={h} label={h === firstLoose && numbered.length ? t("Not numbered", "ক্রমহীন") : undefined} />
          ))}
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

function BookRow({ h, label }: { h: SeriesItem; label?: string }) {
  const t = useT();
  const num = useNum();
  return (
    <li>
      {label && <p className="pt-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">{label}</p>}
      <Link href={workHref(h)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
        <NumberBadge position={h.position} />
        <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} url={h.cover_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-serif leading-snug">{h.title}</p>
          <p className="truncate text-sm text-forest">{h.authors ?? t("Unknown author", "লেখক অজানা")}</p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            {h.year ? <span>{num(h.year)}</span> : null}
            {h.kind === "part" && <Badge>{t("Volume", "খণ্ড")}</Badge>}
          </p>
        </div>
      </Link>
    </li>
  );
}

function VolumeList({ items }: { items: SeriesItem[] }) {
  const { shown, left, more } = usePaged([...items.filter((h) => h.position), ...items.filter((h) => !h.position)]);
  return (
    <>
      <Card className="px-4">
        <ol className="divide-y divide-line">
          {shown.map((h) => (
            <VolumeRow key={h.work_id} h={h} />
          ))}
        </ol>
      </Card>
      <MoreButton left={left} onClick={more} />
    </>
  );
}

/** A collection: cover, title, volume badge; what it holds opens below. */
function VolumeRow({ h }: { h: SeriesItem }) {
  const t = useT();
  const num = useNum();
  const vol = useVolumeLabel()(h.position);
  const [open, setOpen] = useState(false);
  const contents = h.contents ?? [];
  const id = `vol-${h.work_id}`;
  return (
    <li className="py-1">
      <div className="flex items-center gap-2">
        <Link href={workHref(h)} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
          <CatalogCover id={h.work_id} title={h.title} author={h.authors ?? ""} url={h.cover_url} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="font-serif leading-snug">{h.title}</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
              {vol ? <Badge tone="forest">{vol}</Badge> : h.position ? <Badge tone="forest">{h.position}</Badge> : null}
              {h.year ? <span>{num(h.year)}</span> : null}
            </p>
          </div>
        </Link>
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
