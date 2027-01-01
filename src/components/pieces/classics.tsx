"use client";

// Famous public-domain pieces of the catalog (/piece/<slug>), marked "Classic" so nobody takes them for
// a post: they stand under authors' own pieces in Community › Pieces and fill Home's rail.

import { PersonName } from "@/components/names";
import { Landmark } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { pieceFormLabel } from "@/components/social/author-posts";
import { Badge } from "@/components/ui";
import { pieceHref } from "@/lib/links";
import type { ClassicPiece } from "@/lib/reader-data";

let kept: ClassicPiece[] | null = null;
/** Today's selection (null while it loads), fetched once per visit. */
export function useClassics() {
  const [list, setList] = useState(kept);
  useEffect(() => {
    if (kept) return;
    let live = true;
    fetch("/api/posts/classics")
      .then((r) => (r.ok ? (r.json() as Promise<{ pieces: ClassicPiece[] }>) : { pieces: [] }))
      .catch(() => ({ pieces: [] }))
      .then((d) => {
        if (d.pieces.length) kept = d.pieces;
        if (live) setList(d.pieces);
      });
    return () => {
      live = false;
    };
  }, []);
  return list;
}

export function ClassicCard({ piece }: { piece: ClassicPiece }) {
  const t = useT();
  const num = useNum();
  return (
    <Link href={pieceHref(piece.slug ?? piece.id)} className="card-hover flex h-full flex-col rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <span className="flex items-center gap-2">
        <Badge tone="gold" className="h-5 px-2 text-2xs">
          <Landmark size={11} aria-hidden /> {t("Classic", "চিরায়ত")}
        </Badge>
        <span className="text-2xs font-semibold uppercase tracking-wider text-forest">{t(...pieceFormLabel[piece.form])}</span>
      </span>
      <span className="mt-1.5 break-words font-serif text-lg leading-snug">{piece.title}</span>
      <span className="mt-1 line-clamp-3 whitespace-pre-line break-words font-serif text-sm leading-relaxed text-ink-soft">{piece.opening}</span>
      <span className="mt-auto pt-2 text-xs font-medium">
        <PersonName p={{ name: piece.author, alt: piece.authorEn }} />
        {piece.year ? <span className="font-normal text-ink-soft"> · {num(piece.year)}</span> : null}
      </span>
    </Link>
  );
}
