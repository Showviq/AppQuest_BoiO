"use client";

// Quick actions on a cover (D-123): under a mouse a small bar on it, on a phone a sheet when it is held.
// Every cover only carries this light wrapper; the sheet itself is one, loaded on first use (CoverMenuHost).

import { BookCheck, BookOpen, BookmarkCheck, BookmarkPlus, MoreHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { ensureBooks } from "@/components/book-loader";
import { useT } from "@/components/i18n";
import { inReadingList, isReading, useLibrary } from "@/components/library-store";
import { useReading } from "@/components/library/use-reading";
import { useNames } from "@/components/names";
import { cn } from "@/components/ui";
import { capsOf } from "@/lib/book-types";
import { type Book, getBook, rememberBooks } from "@/lib/mock-data";
import { hasProgress, readLoses } from "@/lib/reading";

export type MenuPart = "menu" | "status" | "shelves";
type Ask = { book: Book; part: MenuPart };
const EVENT = "boio:cover-menu";
export const openCoverMenu = (book: Book, part: MenuPart = "menu") => window.dispatchEvent(new CustomEvent<Ask>(EVENT, { detail: { book, part } }));

const Body = dynamic(() => import("./cover-menu-sheet").then((m) => m.CoverMenuSheet), { ssr: false });

/** Mounted once in the app layout. */
export function CoverMenuHost() {
  const [ask, setAsk] = useState<(Ask & { n: number }) | null>(null);
  useEffect(() => {
    const on = (e: Event) => setAsk((was) => ({ ...(e as CustomEvent<Ask>).detail, n: (was?.n ?? 0) + 1 }));
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return ask && <Body key={ask.n} book={ask.book} part={ask.part} />;
}

/** The device must know a book (its pages, its cover) before my lists can show it. */
export async function knowBook(book: Book) {
  await ensureBooks([book.id]);
  if (!getBook(book.id)) rememberBooks([book]);
}

/**
 * The three statuses as buttons, with the book page's rules: a second tap takes a status off, and asks first
 * (`ask`) when that would lose something.
 */
export function useStatuses(book: Book, ask: () => void) {
  const t = useT();
  const { library, logs } = useLibrary();
  const go = useReading();
  const entry = library[book.id];
  const state = { entry, logs: logs.filter((l) => l.bookId === book.id) };
  const read = entry?.shelf === "read";
  const reading = isReading(entry);
  const listed = inReadingList(entry);
  const tap = (act: () => void) => () => void knowBook(book).then(act);
  return [
    { id: "read", on: read, label: t("Read", "পড়েছি"), icon: BookCheck, tap: tap(() => (!read ? go.finish(book.id) : readLoses(state) ? ask() : go.clear(book.id))) },
    { id: "reading", on: reading, label: t("Reading", "পড়ছি"), icon: BookOpen, tap: tap(() => (!reading ? go.start(book.id) : hasProgress(state) ? ask() : go.clear(book.id))) },
    { id: "want", on: listed, label: t("Reading list", "পড়ার তালিকা"), icon: listed ? BookmarkCheck : BookmarkPlus, tap: tap(() => (listed ? go.clear(book.id) : go.want(book.id))) },
  ];
}

const HOLD_MS = 450;
/** A finger that moves this far is scrolling. */
const MOVED = 10;

/**
 * Wraps the link a cover is in. `tile`: the cover fills the wrapper's width from its top, the bar lies on its lower
 * edge. `row`: a list row, the bar stands at its right end.
 */
export function CoverMenu({ book, layout = "tile", className = "", children }: { book: Book; layout?: "tile" | "row"; className?: string; children: React.ReactNode }) {
  const t = useT();
  const { title } = useNames();
  // The bar's buttons are made when a mouse or the keyboard first comes near: a long list stays light.
  const [near, setNear] = useState(false);
  const hold = useRef<{ x: number; y: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const held = useRef(false);
  const touch = useRef(false);
  const letGo = () => {
    if (hold.current) clearTimeout(hold.current.timer);
    hold.current = null;
  };
  useEffect(() => letGo, []);
  const row = layout === "row";

  return (
    <div
      className={cn("cover-hold group/cover relative", className)}
      onPointerEnter={(e) => e.pointerType !== "touch" && setNear(true)}
      onFocus={() => setNear(true)}
      onPointerDown={(e) => {
        held.current = false;
        touch.current = e.pointerType === "touch";
        letGo();
        if (!touch.current) return;
        hold.current = {
          x: e.clientX,
          y: e.clientY,
          timer: setTimeout(() => {
            hold.current = null;
            held.current = true;
            navigator.vibrate?.(10);
            openCoverMenu(book);
          }, HOLD_MS),
        };
      }}
      onPointerMove={(e) => {
        const h = hold.current;
        if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > MOVED) letGo();
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      // The phone's own menu for a held link would cover ours; a right click keeps the browser's.
      onContextMenu={(e) => touch.current && e.preventDefault()}
      onClickCapture={(e) => {
        if (!held.current) return;
        held.current = false; // the finger lifting after a hold is not a tap
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {children}
      <div className={cn("pointer-events-none absolute z-10 flex", row ? "inset-y-0 right-0 items-center" : "@container inset-x-0 top-0 aspect-[2/3] items-end")}>
        <div
          role="group"
          aria-label={title(book)}
          className={cn(
            "flex items-center opacity-0 transition-opacity duration-150 focus-within:pointer-events-auto focus-within:opacity-100 [@media(hover:hover)]:group-hover/cover:pointer-events-auto [@media(hover:hover)]:group-hover/cover:opacity-100",
            row ? "gap-0.5 rounded-full border border-line bg-surface p-0.5 text-ink shadow-md" : "w-full justify-around rounded-b-md bg-black/80 px-0.5 py-1 text-white"
          )}
        >
          {near && <Statuses book={book} row={row} />}
          <button
            type="button"
            aria-haspopup="dialog"
            aria-label={t(`More for ${title(book)}`, `${title(book)}: আরও`)}
            title={t("More", "আরও")}
            onClick={() => openCoverMenu(book)}
            className={barButton(false, row)}
          >
            <MoreHorizontal size={row ? 18 : 16} aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}

const barButton = (on: boolean, row: boolean) =>
  cn(
    "grid shrink-0 place-items-center rounded-full transition-colors",
    row ? "size-9" : "size-6 focus-visible:outline-white",
    on ? "bg-lime text-on-lime" : row ? "text-ink-soft hover:bg-surface-2 hover:text-ink" : "hover:bg-white/25"
  );

function Statuses({ book, row }: { book: Book; row: boolean }) {
  const list = useStatuses(book, () => openCoverMenu(book, "status"));
  if (!capsOf(book.type).log) return null;
  return list.map(({ id, on, label, icon: Icon, tap }) => (
    // Out of the Tab order: one stop a cover is enough, and the sheet behind ⋯ has them all.
    <button key={id} type="button" tabIndex={-1} aria-pressed={on} aria-label={label} title={label} onClick={tap} className={cn(barButton(on, row), !row && id === "reading" && "@max-[6.25rem]:hidden")}>
      <Icon size={row ? 18 : 15} aria-hidden />
    </button>
  ));
}
