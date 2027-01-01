"use client";

// The books of a shelf in one of three views (D-079): covers alone, spines lying in piles on boards, or a
// list with the owner's notes. In the first two a tap opens the book in a popup (book-peek.tsx). The owner
// picks the default; a visitor's switch lasts for the visit.

import { CoverMenu } from "@/components/covers/cover-menu";
import { By, useNames, Title } from "@/components/names";
import { Check, LayoutGrid, LibraryBig, List } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useRef, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";
import { SHELF_VIEWS, type ShelfView } from "@/lib/reader-data";
import { BookPeek } from "./book-peek";
import { TRIM, pileOrder, spineOf } from "./spine";
import { useColours } from "./spine-colours";

const ICON = { covers: LayoutGrid, spines: LibraryBig, list: List };

export function ViewSwitch({ value, onChange }: { value: ShelfView; onChange: (v: ShelfView) => void }) {
  const t = useT();
  const name = { covers: t("Covers", "প্রচ্ছদ"), spines: t("Spines", "তাক"), list: t("List", "তালিকা") };
  return (
    <div role="radiogroup" aria-label={t("View", "দেখার ধরন")} className="flex rounded-full border border-line bg-surface-2 p-1">
      {SHELF_VIEWS.map((v) => {
        const Icon = ICON[v];
        const on = v === value;
        return (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={name[v]}
            title={name[v]}
            onClick={() => onChange(v)}
            className={`flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition-colors ${on ? "bg-surface font-semibold text-forest shadow-xs" : "text-ink-soft hover:text-ink"}`}
          >
            <Icon size={16} aria-hidden />
            <span className={on ? "" : "max-sm:sr-only"}>{name[v]}</span>
          </button>
        );
      })}
    </div>
  );
}

type Props = { bookIds: string[]; notes?: Record<string, string>; numbered?: boolean; view: ShelfView; read?: (id: string) => boolean };

export function ShelfBooks({ bookIds, notes = {}, numbered = false, view, read }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const books = bookIds.map(getBook).filter((b): b is Book => Boolean(b));
  if (view === "list") return <ListView books={books} notes={notes} numbered={numbered} read={read} />;
  return (
    <>
      {view === "spines" ? <PileView books={books} read={read} open={open} onOpen={setOpen} /> : <CoverView books={books} numbered={numbered} read={read} onOpen={setOpen} />}
      <BookPeek books={books} notes={notes} at={open} onMove={setOpen} />
    </>
  );
}

type ViewProps = { books: Book[]; notes: Record<string, string>; numbered: boolean; read?: (id: string) => boolean };

function ReadMark() {
  const t = useT();
  return (
    <span className="grid size-6 place-items-center rounded-full bg-forest text-on-forest shadow-sm" title={t("You've read it", "আপনি পড়েছেন")}>
      <Check size={13} strokeWidth={3} aria-hidden />
      <span className="sr-only">{t("You've read it", "আপনি পড়েছেন")}</span>
    </span>
  );
}

function CoverView({ books, numbered, read, onOpen }: Omit<ViewProps, "notes"> & { onOpen: (id: string) => void }) {
  const n = useNum();
  const names = useNames();
  return (
    <ol className="grid grid-cols-3 gap-4 sm:grid-cols-4">
      {books.map((b, i) => (
        <li key={b.id} className="min-w-0">
          <CoverMenu book={b}>
          <button type="button" aria-haspopup="dialog" aria-label={`${names.title(b)}, ${names.by(b)}`} onClick={() => onOpen(b.id)} className="relative block w-full rounded-lg active:scale-[.97]">
            <BookCover book={b} fill />
            {numbered && <span className="absolute -left-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-lime px-1 text-2xs font-bold text-on-lime shadow-sm">{n(i + 1)}</span>}
            {read?.(b.id) && (
              <span className="absolute -bottom-1.5 -right-1.5">
                <ReadMark />
              </span>
            )}
          </button>
          </CoverMenu>
        </li>
      ))}
    </ol>
  );
}

/** The more books, the further we stand back: narrower piles, thinner spines, then no author. */
function density(count: number, width: number) {
  if (count <= 8) return { piles: Math.max(1, Math.floor(width / 300)), high: 8, row: 50, author: "beside" as const, size: "text-base" };
  if (count <= 40) return { piles: Math.max(2, Math.floor(width / 165)), high: 6, row: 50, author: "under" as const, size: "text-sm" };
  return { piles: Math.max(3, Math.floor(width / 115)), high: 9, row: 25, author: null, size: "text-2xs" };
}

const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

/** Books lying flat, spines towards us, in piles on boards: the titles stay level, which Bangla needs. */
function PileView({ books, read, open, onOpen }: { books: Book[]; read?: (id: string) => boolean; open: string | null; onOpen: (id: string) => void }) {
  const names = useNames();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(340);
  const colours = useColours(books);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const d = density(books.length, width);
  const boards = chunk(chunk(books, d.high).map(pileOrder), d.piles);
  return (
    <div ref={box} className="overflow-hidden rounded-2xl bg-[#2b2018] shadow-[inset_0_0_30px_rgba(0,0,0,.55)] ring-1 ring-black/20">
      {boards.map((piles, i) => (
        <div key={i}>
          <div className="flex items-end gap-2 px-2.5 pt-5">
            {Array.from({ length: d.piles }, (_, k) => (
              <ol key={k} className="flex min-w-0 flex-1 flex-col items-center">
                {(piles[k] ?? []).map((b) => {
                  const s = spineOf(b, colours(b));
                  return (
                    <li key={b.id} className="flex w-full justify-center">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        aria-label={`${names.title(b)}, ${names.by(b)}`}
                        title={`${names.title(b)}, ${names.by(b)}`}
                        onClick={() => onOpen(b.id)}
                        className={`relative flex items-center overflow-hidden rounded-[3px] text-left shadow-[inset_0_2px_0_rgba(255,255,255,.16),inset_0_-5px_6px_-2px_rgba(0,0,0,.28)] transition-transform duration-200 hover:translate-x-1.5 focus-visible:translate-x-1.5 ${open === b.id ? "translate-x-4 brightness-110" : ""}`}
                        style={{ background: s.bg, color: s.fg, height: Math.round(d.row * s.thick), width: `${Math.round(s.length * 100)}%` }}
                      >
                        {TRIM[s.trim].map(([from, to]) => (
                          <span key={from} aria-hidden className="absolute inset-y-0" style={{ background: s.accent, left: `${from * 100}%`, width: `${(to - from) * 100}%` }} />
                        ))}
                        {s.trim === 3 && <span aria-hidden className="absolute inset-x-0 inset-y-[9%] border-y-2" style={{ borderColor: s.accent }} />}
                        <span className={`relative flex min-w-0 flex-1 pl-[9%] pr-[11%] ${d.author === "beside" ? "items-baseline justify-between gap-3" : "flex-col"}`}>
                          <span className={`truncate font-serif leading-tight ${d.size}`}>{names.title(b)}</span>
                          {d.author && <span className={`truncate leading-snug opacity-85 ${d.author === "beside" ? "max-w-[45%] shrink-0 text-xs" : "text-[0.625rem]"}`}><By b={b} /></span>}
                        </span>
                        {read?.(b.id) && <Check size={d.author ? 13 : 10} strokeWidth={3} aria-hidden className="absolute right-[2.5%]" />}
                      </button>
                    </li>
                  );
                })}
              </ol>
            ))}
          </div>
          <div aria-hidden className="h-3 bg-gradient-to-b from-[#a87a48] via-[#8a6238] to-[#5e4022] shadow-[0_5px_8px_rgba(0,0,0,.5)]" />
        </div>
      ))}
      <div aria-hidden className="h-2" />
    </div>
  );
}

function ListView({ books, notes, numbered, read }: ViewProps) {
  const n = useNum();
  return (
    <ol className="divide-y divide-line">
      {books.map((b, i) => (
        <li key={b.id} className="flex gap-3 py-4">
          {numbered && <span className="w-7 shrink-0 pt-1 text-center font-display text-lg font-extrabold tabular-nums text-ink-soft">{n(i + 1)}</span>}
          <Link href={bookHref(b.id)} className="w-16 shrink-0 self-start rounded-md">
            <BookCover book={b} size="sm" fill />
          </Link>
          <div className="min-w-0 flex-1">
            <Link href={bookHref(b.id)} className="font-serif text-lg leading-snug underline-offset-4 hover:underline">
              <Title b={b} />
            </Link>
            <p className="text-sm text-ink-soft"><By b={b} /></p>
            {notes[b.id] && <p className="mt-2 whitespace-pre-line break-words border-l-2 border-lime pl-3 leading-relaxed">{notes[b.id]}</p>}
          </div>
          {read?.(b.id) && (
            <span className="shrink-0 pt-1">
              <ReadMark />
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}
