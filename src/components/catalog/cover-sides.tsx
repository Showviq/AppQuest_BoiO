"use client";

import type { ReactNode } from "react";
import { BookCover, SacredCover } from "@/components/book-cover";
import { ExternalImg } from "@/components/external-media";
import { useT } from "@/components/i18n";
import { spineOf } from "@/components/shelf/spine";
import { useColours } from "@/components/shelf/spine-colours";
import { SpineTrim } from "@/components/shelf/spine-trim";
import { clothFor } from "@/lib/cloth";
import { coverSrc } from "@/lib/cover-src";
import type { Book } from "@/lib/mock-data";
import { isSacredCover } from "@/lib/sacred";

/** What the sides of a book are drawn from: the edition on the page. */
export type CoverOf = {
  id: string;
  title: string;
  /** In the reader's language. */
  author: string;
  url?: string | null;
  /** Boi-O's own About only: nobody else's words go on a back we made. */
  about?: string;
  publisher?: string | null;
  isbn?: string | null;
  pages?: number;
};
/** In CSS px. */
export type BookSize = { w: number; h: number; d: number };

/** How thick the book is beside its width: a thin one looks thin, and its spine still takes a line of letters. */
const depth = (w: number, thick: number) => Math.round(w * Math.max(0.085, (thick - 0.6) * 0.5));

/**
 * The sides of a book, each filling the box it is put in. The one place that decides what they show: we have
 * pictures of fronts only, so back and spine are drawn in the cover's colours. `onRatio`: width by height of the
 * front's picture, once it is known.
 */
export function useCoverSides(c: CoverOf, { w, h }: { w: number; h: number }, onRatio: (r: number) => void): { front: ReactNode; back: ReactNode; spine: ReactNode; d: number } {
  const t = useT();
  const book = { id: c.id, title: c.title, author: c.author, pages: c.pages ?? 0, cover: clothFor(c.id), coverUrl: c.url } as Book;
  const sacred = isSacredCover(c.url);
  const s = spineOf(book, useColours([book], !sacred)(book));
  const d = depth(w, s.thick);

  const cloth = <BookCover book={{ ...book, coverUrl: null }} size="lg" fill />;
  const front = sacred ? (
    <SacredCover title={c.title} url={c.url!} size="lg" fill />
  ) : c.url ? (
    <ExternalImg
      src={coverSrc(c.url)}
      kind="cover"
      entity={{ type: "work", id: c.id }}
      fallback={cloth}
      alt={[c.title, c.author].filter(Boolean).join(" — ")}
      decoding="async"
      onLoad={(e) => {
        const { naturalWidth: x, naturalHeight: y } = e.currentTarget;
        if (x && y) onRatio(x / y);
      }}
      className="size-full rounded-md object-contain shadow-md"
    />
  ) : (
    cloth
  );

  // Letters in cqw, as on the cloth cover. What the height leaves after title, author and foot goes to the About.
  const lines = Math.floor(((h / w) * 100 - 83) / 6.3);
  const back = (
    <div className="@container relative size-full overflow-hidden rounded-md shadow-md" style={{ background: s.bg, color: s.fg }}>
      <SpineTrim spine={s} down />
      <div className="relative flex h-full flex-col px-[10%] py-[15cqw]">
        <p className="line-clamp-3 shrink-0 font-serif text-[7.5cqw] leading-[1.6] [overflow-wrap:anywhere]">{c.title}</p>
        {c.author && <p className="mt-[1.5cqw] line-clamp-1 shrink-0 text-[5.5cqw] leading-snug [overflow-wrap:anywhere]">{c.author}</p>}
        <span aria-hidden className="mt-[4cqw] h-px w-[18%] shrink-0" style={{ background: s.accent }} />
        {c.about && lines > 1 && (
          <p className="mt-[4cqw] line-clamp-3 text-[4.2cqw] leading-normal [overflow-wrap:anywhere]" style={{ WebkitLineClamp: lines }}>{c.about}</p>
        )}
        <div className="mt-auto shrink-0 pt-[3cqw] text-[4.6cqw] leading-snug">
          {c.publisher && <p className="line-clamp-1 [overflow-wrap:anywhere]">{c.publisher}</p>}
          {c.isbn && <p>{t("ISBN", "আইএসবিএন")} <span className="font-mono">{c.isbn}</span></p>}
        </div>
      </div>
    </div>
  );

  // Drawn lying, as on a shelf, then stood up: head on top, the title reads downwards.
  const letters = Math.min(16, Math.round(d * 0.5));
  const spine = (
    <div
      className="absolute left-full top-0 flex origin-top-left rotate-90 items-center overflow-hidden"
      style={{ width: h, height: d, background: s.bg, color: s.fg }}
    >
      <SpineTrim spine={s} />
      <span className="relative flex min-w-0 flex-1 items-baseline justify-between gap-3 whitespace-nowrap pl-[9%] pr-[11%]">
        <span className="truncate font-serif leading-normal" style={{ fontSize: letters }}>{c.title}</span>
        {d >= 24 && c.author && <span className="max-w-[40%] shrink-0 truncate leading-normal" style={{ fontSize: letters * 0.75 }}>{c.author}</span>}
      </span>
    </div>
  );
  return { front, back, spine, d };
}
