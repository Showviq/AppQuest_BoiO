"use client";

// Building blocks for catalog lists: rows, rail tiles, skeletons, chip links.

import { CoverMenu } from "@/components/covers/cover-menu";
import { bookFromHit } from "@/lib/catalog-book";
import { bookType, typeLabel } from "@/lib/book-types";
import { By, Title, useNames } from "@/components/names";
import { Library, Newspaper, Package, Search } from "lucide-react";
import Link from "next/link";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useNum, useT } from "@/components/i18n";
import { Badge, Card, Skeleton, buttonClass } from "@/components/ui";
import { isGenericSeries, seriesName } from "@/lib/catalog-series";
import { bookHref, seriesHref } from "@/lib/links";
import type { Bundle, SeriesHit, WorkHit } from "@/server/catalog/db";

/** Same look as the kit's inactive Chip, for chips that navigate. */
export const chipLink =
  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

/** /book/<slug> for a list hit; on a publisher's list, opened at that publisher's edition. */
export const workHref = (h: Pick<WorkHit, "work_id" | "slug" | "edition_id">) =>
  bookHref(h.slug ?? h.work_id) + (h.edition_id ? `?edition=${encodeURIComponent(h.edition_id)}` : "");

const ROLE: Record<string, [string, string]> = {
  translator: ["Translator", "অনুবাদক"],
  narrator: ["Narrator", "কণ্ঠশিল্পী"],
  editor: ["Editor", "সম্পাদক"],
  illustrator: ["Illustrator", "চিত্রকর"],
};

/** Bangla digits → Latin (num() turns them back in the Bangla UI). */
export const toLatin = (s: string) => s.replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));

/** "ভলিউম ১/২" → "Volume 1/2" / "ভলিউম ১/২"; null when the text has no number. */
export function useVolumeLabel() {
  const t = useT();
  const num = useNum();
  return (position: string | null | undefined) => {
    const m = position && /[\d০-৯][\d০-৯/.–-]*/.exec(position);
    if (!m) return null;
    const n = toLatin(m[0]);
    return t(`Volume ${n}`, `ভলিউম ${num(n)}`);
  };
}

/** Collection / Volume / Magazine badges for a list hit; nothing for a single book. */
export function KindBadges({ h }: { h: Pick<WorkHit, "kind" | "volume" | "kind_hint"> }) {
  const t = useT();
  const type = typeLabel(bookType(h.kind_hint));
  const vol = useVolumeLabel()(h.volume);
  if (h.kind === "periodical") {
    return (
      <Badge>
        <Newspaper size={12} aria-hidden /> {t("Magazine", "পত্রিকা")}
      </Badge>
    );
  }
  const label = type && <Badge>{t(type.en, type.bn)}</Badge>;
  if (h.kind !== "collection" && h.kind !== "part") return label;
  return (
    <>
      {label}
      {h.kind === "collection" ? (
        <Badge tone="forest">
          <Library size={12} aria-hidden /> {t("Collection", "সংকলন")}
        </Badge>
      ) : (
        <Badge>{t("Volume", "খণ্ড")}</Badge>
      )}
      {vol && <Badge>{vol}</Badge>}
    </>
  );
}

/** Up to three covers fanned like a stack of books: the series visual. */
export function SeriesStack({ covers, size = "md" }: { covers: SeriesHit["covers"]; size?: "sm" | "md" }) {
  const w = size === "sm" ? "w-9" : "w-14";
  const box = size === "sm" ? "h-14 w-14" : "h-24 w-24";
  const shown = covers.slice(0, 3);
  return (
    <span className={`relative shrink-0 ${box}`} aria-hidden>
      {shown.length === 0 ? (
        <span className="grid size-full place-items-center rounded-xl bg-forest-soft text-forest">
          <Library size={size === "sm" ? 18 : 26} />
        </span>
      ) : (
        shown.map((c, i) => (
            <span
              key={c.id}
              className={`absolute bottom-0 ${w} drop-shadow-sm`}
              style={{ left: `${i * (size === "sm" ? 18 : 21)}%`, zIndex: 3 - i, transform: `rotate(${(i - 1) * 4}deg)` }}
            >
              <CatalogCover id={c.id} title={c.title} author="" url={c.url} size="sm" fill />
            </span>
          ))
      )}
    </span>
  );
}

/** A series in search results: stacked covers, name, counts, link to /series/<slug>. */
export function SeriesCard({ s }: { s: SeriesHit }) {
  const t = useT();
  const num = useNum();
  return (
    <Link
      href={seriesHref(s.slug ?? s.id)}
      className="flex items-center gap-4 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
    >
      <SeriesStack covers={s.covers} />
      <span className="min-w-0 flex-1">
        <Badge tone="gold" className="mb-1">
          <Library size={12} aria-hidden /> {t("Series", "সিরিজ")}
        </Badge>
        <span className="block font-serif text-xl leading-snug">{seriesName(s.title, s.authors)}</span>
        {s.title_rom && <span className="block truncate text-xs text-ink-soft">{s.title_rom}</span>}
        {s.authors && !isGenericSeries(s.title) && <span className="block truncate text-sm text-forest"><By b={s} /></span>}
        <span className="mt-0.5 block text-xs text-ink-soft">{seriesCount(t, num, s.books, s.collections)}</span>
      </span>
    </Link>
  );
}

/** A series in a rail: stacked covers over its name. */
export function SeriesTile({ s }: { s: SeriesHit }) {
  return (
    <Link href={seriesHref(s.slug ?? s.id)} className="group flex flex-col items-center gap-2 text-center">
      <SeriesStack covers={s.covers} />
      <span className="line-clamp-2 font-serif text-sm leading-tight group-hover:text-forest">{s.title}</span>
    </Link>
  );
}

/**
 * Series cards in search results (/search, /browse?q=): the strong ones (the query names the
 * series) above the books, weaker name matches below them, as in the suggestions dropdown.
 */
export function SeriesSection({ list, className = "" }: { list: SeriesHit[]; className?: string }) {
  const t = useT();
  const num = useNum();
  if (!list.length) return null;
  const id = `g-series-${list[0].strong ? "top" : "more"}`;
  return (
    <section aria-labelledby={id} className={className}>
      <h2 id={id} className="mb-2 font-display text-lg font-bold tracking-tight">
        {t("Series", "সিরিজ")} <span className="text-sm font-normal text-ink-soft tabular-nums">{num(list.length)}</span>
      </h2>
      <ul className="flex flex-col gap-2">
        {list.map((x) => (
          <li key={x.id}>
            <SeriesCard s={x} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** "16 books · 3 collections". */
export const seriesCount = (
  t: (en: string, bn: string) => string,
  num: (n: number | string) => string,
  books: number,
  collections: number,
) =>
  [
    books ? t(`${num(books)} ${books === 1 ? "book" : "books"}`, `${num(books)}টি বই`) : null,
    collections ? t(`${num(collections)} ${collections === 1 ? "collection" : "collections"}`, `${num(collections)}টি সংকলন`) : null,
  ]
    .filter(Boolean)
    .join(" · ");

/** List row: cover, title, author, year · publisher, edition count. */
export function WorkRow({ h, second = false }: { h: WorkHit; /** Its second title too: search results (D-118). */ second?: boolean }) {
  const t = useT();
  const { title } = useNames();
  const num = useNum();
  const roles = (h.role ?? "").split(",").filter((r) => r && r !== "author" && ROLE[r]);
  return (
    <li>
    <CoverMenu book={bookFromHit(h)} layout="row">
      <Link href={workHref(h)} className="-mx-2 flex gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
        <CatalogCover id={h.work_id} title={title(h)} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-serif text-lg leading-snug"><Title b={h} /></p>
          {second && h.title_rom && h.title_rom !== title(h) && <p className="truncate text-xs text-ink-soft">{h.title_rom}</p>}
          <p className="mt-0.5 truncate text-sm text-forest"><By b={h} /></p>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
            {h.year ? <span>{num(h.year)}</span> : null}
            {(h.publisher_bn || h.publisher_en) && <span className="truncate">{h.publisher_bn ?? h.publisher_en}</span>}
            <KindBadges h={h} />
            <NoBanglaBadge h={h} />
            {h.edition_count > 1 && <Badge tone="forest">{t(`${num(h.edition_count)} editions`, `${num(h.edition_count)}টি সংস্করণ`)}</Badge>}
            {roles.map((r) => (
              <Badge key={r} tone="gold">
                {t(...ROLE[r])}
              </Badge>
            ))}
          </p>
        </div>
      </Link>
      </CoverMenu>
    </li>
  );
}

/** D-095: a foreign book we hold in no Bangla edition. */
export function NoBanglaBadge({ h }: { h: Pick<WorkHit, "no_bangla"> }) {
  const t = useT();
  return h.no_bangla ? <Badge>{t("No Bangla edition found", "বাংলা সংস্করণ পাওয়া যায়নি")}</Badge> : null;
}

/** Cover + title + author, for rails. */
export function WorkTile({ h }: { h: WorkHit }) {
  const { title } = useNames();
  return (
    <CoverMenu book={bookFromHit(h)} className="w-28 shrink-0">
    <Link href={workHref(h)} className="group block rounded-lg">
      <span className="block transition-transform duration-200 group-hover:-translate-y-0.5">
        <CatalogCover id={h.work_id} title={title(h)} author={h.authors ?? ""} authorEn={h.authors_en} url={h.cover_url} fill />
      </span>
      <span className="mt-2 block line-clamp-2 font-serif text-sm leading-snug underline-offset-4 group-hover:underline"><Title b={h} /></span>
      <span className="block line-clamp-1 text-xs text-ink-soft">{h.authors || h.maker ? <By b={h} /> : (h.publisher_bn ?? h.publisher_en)}</span>
    </Link>
    </CoverMenu>
  );
}

/** Placeholder rows matching WorkRow. */
export function SkeletonWorkRows({ rows = 6 }: { rows?: number }) {
  return (
    <ul aria-hidden className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex gap-3 py-3">
          <Skeleton className="aspect-[2/3] w-14 shrink-0 rounded-md" />
          <div className="flex flex-1 flex-col gap-2 pt-1">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-3 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * An ISBN scan that hit a store bundle (catalog.bundle): not a book, so no book page. Shows its
 * title and the books inside when known, else a search for the title.
 */
export function BundleNotice({ bundle, className = "" }: { bundle: Bundle; className?: string }) {
  const t = useT();
  return (
    <Card className={`p-4 ${className}`}>
      <section aria-labelledby="bundle-head">
        <p className="flex items-center gap-2 text-sm font-semibold text-forest">
          <Package size={16} aria-hidden /> {t("This is a store bundle", "এটি দোকানের একটি বান্ডেল")}
        </p>
        <h2 id="bundle-head" className="mt-1 break-words font-serif text-lg leading-snug">
          {bundle.title}
        </h2>
        {bundle.works.length > 0 ? (
          <ul className="mt-2 divide-y divide-line">
            {bundle.works.map((h) => (
              <WorkRow key={h.work_id} h={h} />
            ))}
          </ul>
        ) : (
          <Link href={`/browse?q=${encodeURIComponent(bundle.title)}`} className={buttonClass("outline", "sm", "mt-3")}>
            <Search size={16} aria-hidden /> {t("Search the books", "বইগুলো খুঁজুন")}
          </Link>
        )}
      </section>
    </Card>
  );
}
