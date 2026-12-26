"use client";

import { Heart } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Emblem } from "@/components/characters/emblem";
import { useNum, useT } from "@/components/i18n";
import { type Entry, isRead, useLibrary } from "@/components/library-store";
import { cn } from "@/components/ui";
import { type CastBook, type CastIndex, type Character, SHORT_ID, characterHref, shortId } from "@/lib/characters";

type Library = Record<string, Entry>;
/** How well I know a character: books read, out of the single books (a collected volume counts as read, not as a book to go). */
export type Met = { read: number; of: number; met: boolean };

/** The books I read, in the short form the index uses. */
const readIds = (library: Library) => new Set(Object.keys(library).filter((id) => isRead(library[id])).map(shortId));
function count(ids: string, read: Set<string>) {
  let n = 0;
  for (let i = 0; i < ids.length; i += SHORT_ID) if (read.has(ids.slice(i, i + SHORT_ID))) n++;
  return n;
}
export function metIn(list: CastIndex["lists"][number], library: Library, mine = readIds(library)): Met {
  const read = count(list.books, mine);
  return { read, of: list.books.length / SHORT_ID, met: read > 0 || count(list.volumes, mine) > 0 };
}

/** The next book: where to start, or the first one here I haven't read. */
export function nextBook(start: string, met: boolean, books: CastBook[], library: Library): CastBook | undefined {
  // Some are only sold in collected volumes: then those are the books.
  const single = books.filter((b) => !b.collection);
  const left = (single.length ? single : books).filter((b) => !isRead(library[b.id]));
  return met ? left[0] : (left.find((b) => b.id === start) ?? left[0]);
}

let asked: Promise<CastIndex | null> | undefined;
/** Whom I have met, for every character; null until it is known. Someone with no book read asks the server for nothing. */
export function useMet(): Record<string, Met> | null {
  const { library } = useLibrary();
  const [index, setIndex] = useState<CastIndex | null>(null);
  const mine = useMemo(() => readIds(library), [library]);
  const any = mine.size > 0;
  useEffect(() => {
    if (!any) return;
    asked ??= fetch("/api/characters")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then((x) => {
        if (!x) asked = undefined;
        return x;
      });
    let on = true;
    void asked.then((x) => on && setIndex(x));
    return () => {
      on = false;
    };
  }, [any]);
  return useMemo(() => {
    if (!index) return null;
    const lists = index.lists.map((l) => metIn(l, {}, mine));
    return Object.fromEntries(Object.entries(index.of).map(([id, at]) => [id, lists[at]]));
  }, [index, mine]);
}

export function CharacterCard({ c, met: known, hearts = 0 }: { c: Character; met?: Met; hearts?: number }) {
  const t = useT();
  const num = useNum();
  const { read, of, met } = known ?? { read: 0, of: 0, met: false };
  return (
    <Link href={characterHref(c.id)} className="card-hover block h-full overflow-hidden rounded-2xl border border-line bg-surface shadow-xs">
      <Emblem id={c.id} className="aspect-square w-full" />
      <span className="block p-3">
        <span className="flex items-center justify-between gap-2">
          <span className="line-clamp-2 font-serif text-lg leading-tight">{t(c.en, c.bn)}</span>
          {hearts > 0 && (
            <span className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-ink-soft" aria-label={t(`${hearts} hearts`, `${num(hearts)}টি হার্ট`)}>
              <Heart size={12} aria-hidden /> {num(hearts)}
            </span>
          )}
        </span>
        <span className={cn("mt-0.5 block text-xs tabular-nums", met ? "font-medium text-forest" : "text-ink-soft")}>
          {met ? (read ? t(`Met in ${read} of ${of}`, `${num(of)}টির ${num(read)}টিতে দেখা`) : t("Met", "দেখা হয়েছে")) : t("Not met yet", "এখনো দেখা হয়নি")}
        </span>
      </span>
    </Link>
  );
}

/** A small round one with the name under it: rails, the cast map, a profile. */
export function CharacterDot({ c, note, onMap = false, className = "" }: { c: Character; note?: string; /** Its label covers the line behind it. */ onMap?: boolean; className?: string }) {
  const t = useT();
  return (
    <Link href={characterHref(c.id)} data-on-map={onMap || undefined} className={cn("group flex w-20 flex-col items-center gap-1 text-center", className)}>
      <Emblem id={c.id} className="size-16 rounded-full shadow-sm ring-2 ring-surface transition-transform group-hover:-translate-y-0.5" />
      <span className="rounded-md px-1 group-data-[on-map]:bg-surface">
        <span className="line-clamp-2 text-sm font-medium leading-tight group-hover:text-forest">{t(c.en, c.bn)}</span>
        {note && <span className="block text-xs leading-tight text-ink-soft">{note}</span>}
      </span>
    </Link>
  );
}
