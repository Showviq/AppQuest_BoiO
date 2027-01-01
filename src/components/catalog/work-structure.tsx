"use client";

// Collections, volumes and series on the book page (catalog/sql/004_series.sql):
// kind badge, "Series: X #3" with previous/next, "Part of …", "Contains: …" and "Also in: …".
// Ratings stay per work: each contained book shows its own, never the collection's.

import { bookFromRelated } from "@/lib/catalog-book";
import { CoverMenu } from "@/components/covers/cover-menu";
import { ChevronLeft, ChevronRight, Feather } from "lucide-react";
import Link from "@/components/link";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { By } from "@/components/names";
import { Stars } from "@/components/stars";
import { Badge, Card } from "@/components/ui";
import { bookHref, pieceHref, seriesHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import type { ContentItem, RelatedWork, SeriesRef, Work } from "@/server/catalog/db";
import { typeLabel } from "@/lib/book-types";

/** "#3" for a number, the text itself for "ভলিউম ১২" / "১ম পর্ব". */
export const positionLabel = (p: string | null) => (!p ? "" : /^[\d০-৯.–\-/]+$/.test(p) ? `#${p}` : p);

/**
 * Badges next to the title: Collection / Volume / Magazine, and the book type when it is not an
 * ordinary book (Report, Reference, Study guide: lib/book-types.ts). Nothing for a single book.
 */
export function KindBadge({ work }: { work: Pick<Work, "kind"> & Partial<Pick<Work, "type">> }) {
  const t = useT();
  const kind =
    work.kind === "collection" ? <Badge tone="forest">{t("Collection", "সংকলন")}</Badge>
    : work.kind === "part" ? <Badge>{t("Volume", "খণ্ড")}</Badge>
    : work.kind === "periodical" ? <Badge>{t("Magazine", "পত্রিকা")}</Badge>
    : null;
  const label = work.type && work.type !== "periodical" ? typeLabel(work.type) : null;
  if (!kind && !label) return null;
  return (
    <>
      {kind}
      {label && <Badge>{t(label.en, label.bn)}</Badge>}
    </>
  );
}

/** Header lines: "Part of <whole> · ১ম পর্ব" and one "Series: <name> #3" per series, with prev/next. */
export function SeriesLines({ work }: { work: Work }) {
  const t = useT();
  if (!work.part_of && work.series.length === 0) return null;
  return (
    <div className="mt-1 flex flex-col gap-1 text-sm text-ink-soft">
      {work.part_of && (
        <p>
          {t("Part of ", "")}
          <Link href={bookHref(work.part_of.slug ?? work.part_of.id)} className="font-medium text-forest underline-offset-4 hover:underline">
            {work.part_of.title}
          </Link>
          {t("", "-এর অংশ")}
          {work.part_of.detail ? ` · ${work.part_of.detail}` : ""}
        </p>
      )}
      {work.series.map((s) => (
        <SeriesLine key={s.id} s={s} />
      ))}
    </div>
  );
}

function SeriesLine({ s }: { s: SeriesRef }) {
  const t = useT();
  const nb = (w: SeriesRef["prev"], dir: "prev" | "next") =>
    w && (
      <Link
        href={bookHref(w.slug ?? w.id)}
        aria-label={`${dir === "prev" ? t("Previous", "আগের") : t("Next", "পরের")}: ${w.title}`}
        title={w.title}
        className="inline-flex size-9 items-center justify-center rounded-full border border-line text-ink hover:bg-surface-2"
      >
        {dir === "prev" ? <ChevronLeft size={16} aria-hidden /> : <ChevronRight size={16} aria-hidden />}
      </Link>
    );
  return (
    <p className="flex flex-wrap items-center gap-2">
      <span>
        {t("Series: ", "সিরিজ: ")}
        <Link href={seriesHref(s.slug ?? s.id) + (s.set_key ? `?set=${encodeURIComponent(s.set_key)}` : "")} className="font-medium text-forest underline-offset-4 hover:underline">
          {s.title}
        </Link>
        {s.position ? ` ${positionLabel(s.position)}` : ""}
        {s.set ? ` · ${s.set}` : ""}
      </span>
      {(s.prev || s.next) && (
        <span className="inline-flex gap-1">
          {nb(s.prev, "prev")}
          {nb(s.next, "next")}
        </span>
      )}
    </p>
  );
}

/** One book in a list: cover, title, author and its own rating (demo or mine). */
function Row({
  w,
  position,
  title,
  author,
  piece,
}: {
  w: RelatedWork | null;
  position?: string;
  title: string;
  author?: string | null;
  /** A Contents item that is a famous piece with its own page (docs/catalog/pieces.md "Pieces"). */
  piece?: ContentItem["piece"];
}) {
  const t = useT();
  const { library } = useLibrary();
  const rating = w ? (library[w.id]?.rating ?? getBook(w.id)?.rating ?? 0) : 0;
  const body = (
    <>
      {position && <span className="w-8 shrink-0 text-center font-display text-sm font-semibold tabular-nums text-ink-soft">{position}</span>}
      {w ? (
        <CatalogCover id={w.id} title={w.title} author={w.authors ?? ""} authorEn={w.authors_en} url={w.cover_url} size="sm" />
      ) : null}
      <div className="min-w-0 flex-1">
        <p className={`font-serif leading-snug ${w || piece ? "" : "text-ink-soft"}`}>
          {piece && !w && <Feather size={13} className="mr-1 inline text-marigold" aria-hidden />}
          {w?.title ?? title}
        </p>
        {(w?.authors ?? author) && <p className="truncate text-sm text-forest"><By b={w?.authors ? w : { author }} /></p>}
        {rating > 0 && (
          <span className="mt-1 flex items-center gap-1 text-xs text-ink-soft">
            <Stars value={rating} size={11} />
            <span className="sr-only">{t(`Rated ${rating}`, `রেটিং ${rating}`)}</span>
          </span>
        )}
      </div>
    </>
  );
  return (
    <li>
      {w ? (
        <CoverMenu book={bookFromRelated(w)} layout="row">
          <Link href={bookHref(w.slug ?? w.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
            {body}
          </Link>
        </CoverMenu>
      ) : piece ? (
        <Link href={pieceHref(piece.slug ?? piece.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-3 py-3">{body}</div>
      )}
    </li>
  );
}

function Heading({ id, children, meta }: { id: string; children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 id={id} className="font-display text-lg font-semibold tracking-tight">
        {children}
      </h2>
      {meta && <span className="text-sm text-ink-soft">{meta}</span>}
    </div>
  );
}

/** "Contains: …" for a collection (in order) and "Also in: …" for a work inside collections. */
export function WorkStructure({ work }: { work: Work }) {
  const t = useT();
  const num = useNum();
  return (
    <>
      {work.contents.length > 0 && (
        <section aria-labelledby="w-contains" className="mt-8">
          <Heading id="w-contains" meta={num(work.contents.length)}>
            {t("Contains", "যা আছে")}
          </Heading>
          <Card className="px-4">
            <ol className="divide-y divide-line">
              {work.contents.map((c) => (
                <Row key={c.position} w={c.work} position={num(c.position)} title={c.title} author={c.author} piece={c.piece} />
              ))}
            </ol>
          </Card>
        </section>
      )}
      {work.contained_in.length > 0 && (
        <section aria-labelledby="w-also" className="mt-8">
          <Heading id="w-also" meta={num(work.contained_in.length)}>
            {t("Also in", "যে সংকলনে আছে")}
          </Heading>
          <ul className="divide-y divide-line">
            {work.contained_in.map((c) => (
              <Row key={c.id} w={c} title={c.title} />
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
