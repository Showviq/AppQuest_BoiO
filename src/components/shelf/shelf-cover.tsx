"use client";

// A shelf's cover (D-079), 16:9 everywhere: art made from its books (cover-art.ts) or the reader's own photo.

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ensureBooks } from "@/components/book-loader";
import { type Book, getBook } from "@/lib/mock-data";
import type { ShelfCoverStyle } from "@/lib/reader-data";
import { ART_BOOKS, DEFAULT_COLOR, W, coverArt, toSvg } from "./cover-art";
import { useColours } from "./spine-colours";

export type CoverShelf = { name: string; color?: string; bookIds: string[]; coverBookId?: string; coverStyle?: ShelfCoverStyle; photo?: string };

const coverIds = (s: CoverShelf, n: number) =>
  (s.coverBookId ? [s.coverBookId, ...s.bookIds.filter((b) => b !== s.coverBookId)] : s.bookIds).slice(0, n + 6); // a few spare: some may still be loading

/** The books a cover shows, the chosen cover book first. */
export function coverBooks(s: CoverShelf, n = ART_BOOKS): Book[] {
  return coverIds(s, n)
    .map(getBook)
    .filter((b): b is Book => Boolean(b))
    .slice(0, n);
}

/** The style that can be drawn: a photo style without its photo falls back to the wall. */
export const drawnStyle = (s: CoverShelf): ShelfCoverStyle => (s.coverStyle === "photo" && !s.photo ? "collage" : (s.coverStyle ?? "collage"));
const NEEDS_COLOURS: ShelfCoverStyle[] = ["spines", "stack", "stripes"];
const H = 90;

export function ShelfCover({ shelf, className = "" }: { shelf: CoverShelf; className?: string }) {
  const style = drawnStyle(shelf);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const box = useRef<HTMLSpanElement>(null);
  // An <svg> can't load its pictures lazily, so the art waits until it is nearly on screen.
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (near || !box.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setNear(true), { rootMargin: "300px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [near]);
  // A list of shelves comes without their books (up to 66 each): the ones nearly on screen ask for theirs.
  const [, redraw] = useState(0);
  const wanted = near && style !== "photo" ? coverIds(shelf, ART_BOOKS).join() : "";
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    void ensureBooks(wanted.split(",")).then((added) => added && !gone && redraw((x) => x + 1));
    return () => {
      gone = true;
    };
  }, [wanted]);
  const books = style === "photo" ? [] : coverBooks(shelf);
  const colours = useColours(books, near && NEEDS_COLOURS.includes(style));
  const look = JSON.stringify([shelf.name, shelf.color, style, books.map((b) => [b.id, b.coverUrl, colours(b)?.bg])]);
  const art = useMemo(
    () => (near && style !== "photo" ? toSvg(coverArt({ ...shelf, coverStyle: style }, books, colours, H), id) : ""),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `look` is everything the art depends on
    [near, look, id],
  );
  return (
    <span ref={box} aria-hidden className={`relative block aspect-video w-full overflow-hidden rounded-2xl ${className}`} style={{ background: shelf.color ?? DEFAULT_COLOR }}>
      {style === "photo" ? (
        // eslint-disable-next-line @next/next/no-img-element -- the reader's own small picture
        <img src={shelf.photo} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      ) : (
        <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 size-full" dangerouslySetInnerHTML={{ __html: art }} />
      )}
      <span className="absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-black/10" />
    </span>
  );
}
