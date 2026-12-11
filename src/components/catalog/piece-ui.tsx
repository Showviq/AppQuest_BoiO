"use client";

// Famous poems, short stories, novellas and essays (catalog.piece; catalog/RULES.md "Pieces").
// A piece is not a book: no log, rating, review or highlight, only a heart (an experimental signal
// of which famous pieces readers care about; hearts: components/social/hearts.tsx). Its page lists
// the catalog books that hold it, and links to the free text only when it is public domain.

import { BookOpen, ChevronRight, ExternalLink, Feather } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { CatalogCover } from "@/components/catalog/catalog-cover";
import { useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { HeartButton, useHearts } from "@/components/social/hearts";
import { Accordion, BackButton, Badge, Card, Chip, EmptyState, Rail } from "@/components/ui";
import { authorHref, bookHref, pieceHref } from "@/lib/links";
import type { Piece, PieceKind, PieceRef } from "@/server/catalog/db";

export const PIECE_KIND: Record<PieceKind, [string, string]> = {
  poem: ["Poem", "কবিতা"],
  story: ["Short story", "ছোটগল্প"],
  novella: ["Novella", "বড়গল্প"],
  essay: ["Essay", "প্রবন্ধ"],
};

const href = (p: Pick<PieceRef, "id" | "slug">) => pieceHref(p.slug ?? p.id);

/** /piece/<slug>: title, author, kind and year, the books that hold it, Read free (public domain only) and the heart. */
export function PieceView({ piece }: { piece: Piece }) {
  const t = useT();
  const num = useNum();
  return (
    <>
      <BackButton />
      <header className="relative overflow-hidden pb-2">
        <Lotus className="pointer-events-none absolute -right-16 -top-12 size-64 text-marigold opacity-15" />
        <div className="relative">
          <p className="flex flex-wrap items-center gap-1">
            <Badge tone="forest">
              <Feather size={12} aria-hidden /> {t(...PIECE_KIND[piece.kind])}
            </Badge>
          </p>
          <h1 className="mt-2 break-words font-serif text-3xl leading-tight">{piece.title}</h1>
          {piece.title_en && piece.title_en !== piece.title && <p className="text-sm text-ink-soft">{piece.title_en}</p>}
          <p className="mt-1 font-medium text-forest">
            <Link href={authorHref(piece.author.slug ?? piece.author.id)} className="underline-offset-4 hover:underline">
              {piece.author.name}
            </Link>
            {piece.year ? <span className="font-normal text-ink-soft"> · {num(piece.year)}</span> : null}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <HeartButton kind="piece" id={piece.id} className="border border-line px-3" />
            {piece.read_url && (
              <a
                href={piece.read_url}
                target="_blank"
                rel="noopener nofollow"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line px-3 text-sm font-medium text-forest hover:bg-surface-2"
              >
                <BookOpen size={15} aria-hidden /> {t("Read free", "বিনামূল্যে পড়ুন")} <ExternalLink size={13} aria-hidden />
              </a>
            )}
          </div>
        </div>
      </header>

      <section aria-labelledby="p-in" className="mt-8">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <h2 id="p-in" className="font-display text-lg font-semibold tracking-tight">
            {t("Appears in", "যে বইয়ে আছে")}
          </h2>
          {piece.books.length > 0 && <span className="text-sm text-ink-soft">{num(piece.books.length)}</span>}
        </div>
        {piece.books.length === 0 ? (
          <EmptyState compact icon={BookOpen} title={t("No book on Boi-O lists it yet", "বই-ও-তে এখনো কোনো বইয়ে তালিকাভুক্ত নয়")} />
        ) : (
          <Card className="px-4">
            <ul className="divide-y divide-line">
              {piece.books.map((b) => (
                <li key={b.id}>
                  <Link href={bookHref(b.slug ?? b.id)} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-surface-2">
                    <CatalogCover id={b.id} title={b.title} author={b.authors ?? ""} url={b.cover_url} size="sm" />
                    <div className="min-w-0 flex-1">
                      <p className="font-serif leading-snug">{b.title}</p>
                      {b.authors && <p className="truncate text-sm text-forest">{b.authors}</p>}
                    </div>
                    <ChevronRight size={16} className="shrink-0 text-ink-soft" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </section>
    </>
  );
}

/** One piece in a list: title, kind (and year), heart count. */
export function PieceRow({ p, detail }: { p: PieceRef; detail?: string | null }) {
  const t = useT();
  const num = useNum();
  return (
    <li className="flex items-center gap-2">
      <Link href={href(p)} className="-mx-2 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
        <Feather size={16} className="shrink-0 text-marigold" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-serif leading-snug text-ink">{p.title}</span>
          <span className="block text-xs text-ink-soft">
            {[detail, t(...PIECE_KIND[p.kind]), p.year ? num(p.year) : null].filter(Boolean).join(" · ")}
          </span>
        </span>
      </Link>
      <HeartButton kind="piece" id={p.id} />
    </li>
  );
}

/**
 * "Famous poems and stories" on an author page: an accordion with the author's notable pieces,
 * sorted by fame (Wikimedia links) or by readers' hearts ("Most loved").
 */
export function FamousPieces({ pieces }: { pieces: PieceRef[] }) {
  const t = useT();
  const num = useNum();
  const { count } = useHearts();
  const [sort, setSort] = useState<"famous" | "loved">("famous");
  const list = useMemo(
    () => (sort === "loved" ? [...pieces].sort((a, b) => count("piece", b.id) - count("piece", a.id)) : pieces),
    [pieces, sort, count],
  );
  if (pieces.length === 0) return null;
  return (
    <Card className="mt-4 px-4">
      <Accordion title={t("Famous poems and stories", "বিখ্যাত কবিতা ও গল্প")} meta={num(pieces.length)}>
        {pieces.length > 1 && (
          <Rail as="div" role="group" label={t("Sort", "সাজান")} bleed={false} className="gap-2 pb-2">
            <Chip active={sort === "famous"} onClick={() => setSort("famous")}>
              {t("Famous", "বিখ্যাত")}
            </Chip>
            <Chip active={sort === "loved"} onClick={() => setSort("loved")}>
              {t("Most loved", "সবচেয়ে প্রিয়")}
            </Chip>
          </Rail>
        )}
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <PieceRow key={p.id} p={p} />
          ))}
        </ul>
      </Accordion>
    </Card>
  );
}

/** On a book page: famous pieces in this book that are not on a Contents line. */
export function BookPieces({ pieces }: { pieces: (PieceRef & { detail: string | null })[] }) {
  const t = useT();
  const num = useNum();
  if (pieces.length === 0) return null;
  return (
    <Card className="mt-6 px-4">
      <Accordion title={t("Famous pieces in this book", "এই বইয়ের বিখ্যাত লেখা")} meta={num(pieces.length)}>
        <ul className="divide-y divide-line">
          {pieces.map((p) => (
            <PieceRow key={p.id} p={p} />
          ))}
        </ul>
      </Accordion>
    </Card>
  );
}
