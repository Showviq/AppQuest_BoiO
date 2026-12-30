"use client";

// "Your copy" (D-072): which edition the reader has and how many pages it has. Progress is a page
// number in that copy. Used by the progress form, so it is the same on the book page, in My library
// and in the + sheet.

import { BookOpen, Check, ChevronLeft, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { rememberEditionCovers } from "@/components/library/my-cover";
import { useLibrary } from "@/components/library-store";
import { useToast } from "@/components/toast";
import { Button, Spinner, cn, field, searchField } from "@/components/ui";
import { type EditionChoice, copyPages, editionLabel, nextVolume, volumeLabel } from "@/lib/editions";
import type { Book } from "@/lib/mock-data";
import { UUID_RE } from "@/lib/reader-data";

/** The list gets a search box from this many editions. */
const SEARCH_FROM = 8;
const PAGES_MAX = 100_000;
const known = new Map<string, EditionChoice[]>();

/** A book's editions: the book page's own list, else fetched once. undefined while loading. */
export function useEditions(bookId: string, given?: EditionChoice[]): EditionChoice[] | undefined {
  const [list, setList] = useState(() => given ?? known.get(bookId) ?? (UUID_RE.test(bookId) ? undefined : []));
  useEffect(() => {
    if (given || known.has(bookId) || !UUID_RE.test(bookId)) return;
    const ctl = new AbortController();
    fetch(`/api/catalog/works/${bookId}/editions`, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { editions: EditionChoice[] }) => {
        known.set(bookId, d.editions);
        setList(d.editions);
      })
      .catch(() => {
        // Offline or the catalog is busy: the page count can still be typed.
        if (!ctl.signal.aborted) setList([]);
      });
    return () => ctl.abort();
  }, [bookId, given]);
  const out = given ?? list;
  useEffect(() => {
    if (out) rememberEditionCovers(out);
  }, [out]);
  return out;
}

/** One line: the copy and its length, with Change (or Add page count). */
export function CopyRow({ book, editions, onChange }: { book: Book; editions?: EditionChoice[]; onChange: () => void }) {
  const t = useT();
  const num = useNum();
  const { library } = useLibrary();
  const entry = library[book.id];
  const ed = editions?.find((e) => e.id === entry?.editionId);
  const pages = copyPages(entry, book);
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-2 py-2 pl-3 pr-2 text-sm">
      <BookOpen size={16} className="shrink-0 text-ink-soft" aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-ink-soft">{t("Your copy", "আপনার কপি")}</span>
        <span className="block truncate">
          {[ed && editionLabel(ed, t, num), pages > 0 ? `${num(pages)} ${t("pages", "পৃষ্ঠা")}` : t("page count unknown", "পৃষ্ঠাসংখ্যা অজানা")]
            .filter(Boolean)
            .join(" · ")}
        </span>
      </span>
      <Button size="sm" variant="ghost" className="shrink-0 text-forest" onClick={onChange}>
        {pages > 0 ? t("Change", "বদলান") : t("Add pages", "পৃষ্ঠা দিন")}
      </Button>
    </div>
  );
}

/** Pick the edition, correct or add its page count. `next`: the volume is finished, so opens on the one after it, or on "Another edition" when that is not in the list. */
export function CopyForm({ book, editions, next, onDone }: { book: Book; editions?: EditionChoice[]; next?: boolean; onDone: () => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const { library, set } = useLibrary();
  const entry = library[book.id];
  const [after] = useState(() => {
    const mine = next ? editions?.find((e) => e.id === entry?.editionId) : undefined;
    return mine && editions ? nextVolume(mine, editions) : undefined;
  });
  const first = next ? after?.id : entry?.editionId;
  const [picked, setPicked] = useState<string | undefined>(first);
  const [pages, setPages] = useState(() => String((next ? after?.pages : copyPages(entry, book)) || ""));
  const [q, setQ] = useState("");
  const list = editions ?? [];
  const needle = q.trim().toLowerCase();
  const shown = list
    .filter((e) => !needle || [e.title, e.publisher, e.year, e.translators, e.volume && volumeLabel(e.volume, t, num)].join(" ").toLowerCase().includes(needle))
    // The reader's own first (or the volume to read next), so a long list opens on it.
    .sort((a, b) => Number(b.id === first) - Number(a.id === first));
  const n = Number(pages);
  // An edition that is not listed says nothing by itself: it needs its page count.
  const missing = list.length > 0 && !picked && pages === "";
  const bad = pages !== "" && !(Number.isInteger(n) && n >= 1 && n <= PAGES_MAX);

  const row = (id: string | undefined, main: string, sub: string, count: number | null, cover?: string | null) => {
    const on = picked === id;
    return (
      <li key={id ?? "other"}>
        <button
          type="button"
          role="radio"
          aria-checked={on}
          onClick={() => {
            setPicked(id);
            setPages(count ? String(count) : "");
          }}
          className={cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm", on ? "bg-forest-soft" : "hover:bg-surface-2")}
        >
          {cover !== undefined && (
            <span className="w-8 shrink-0" aria-hidden>
              <BookCover book={{ ...book, coverUrl: cover }} size="sm" fill />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{main}</span>
            {sub && <span className="block truncate text-xs text-ink-soft">{sub}</span>}
          </span>
          {count ? (
            <span className="shrink-0 text-xs tabular-nums text-ink-soft">
              {num(count)} {t("pages", "পৃষ্ঠা")}
            </span>
          ) : null}
          <Check size={16} className={cn("shrink-0 text-forest", !on && "invisible")} aria-hidden />
        </button>
      </li>
    );
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (bad || missing) return;
        // Another volume of the book starts at its own first page.
        const volumeOf = (id?: string) => list.find((e) => e.id === id)?.volume ?? null;
        const turned = entry?.shelf === "reading" && (next ? picked === undefined || picked !== entry.editionId : volumeOf(picked) !== null && volumeOf(picked) !== volumeOf(entry.editionId));
        set(book.id, { editionId: picked, pages: n || undefined, ...(turned ? { page: 0 } : {}) });
        toast(t("Copy saved", "কপি সংরক্ষিত"), "success");
        onDone();
      }}
    >
      <button type="button" onClick={onDone} className="-ml-1 mb-2 inline-flex min-h-9 items-center gap-1 rounded-full pr-2 text-sm font-semibold text-forest">
        <ChevronLeft size={16} aria-hidden /> {t("Your copy", "আপনার কপি")}
      </button>
      {!editions && (
        <p role="status" className="flex justify-center py-6" aria-label={t("Loading", "লোড হচ্ছে")}>
          <Spinner />
        </p>
      )}
      {list.length >= SEARCH_FROM && (
        <div className="relative mb-2">
          <Search size={16} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("Publisher, year, translator", "প্রকাশক, সাল, অনুবাদক")}
            aria-label={t("Filter editions", "সংস্করণ খুঁজুন")}
            className={searchField}
          />
        </div>
      )}
      {list.length > 0 && (
        <ul role="radiogroup" aria-label={t("Edition", "সংস্করণ")} className="-mx-1 max-h-[38dvh] overflow-y-auto overscroll-contain px-1">
          {shown.map((e) => row(e.id, e.publisher || t("Publisher unknown", "প্রকাশক অজানা"), editionLabel({ ...e, publisher: e.translators }, t, num), e.pages, e.cover))}
          {row(undefined, t("Another edition", "অন্য সংস্করণ"), "", null)}
        </ul>
      )}
      <label className="mt-3 flex items-center justify-between gap-3 text-sm">
        <span>{t("Pages in your copy", "আপনার কপিতে কত পৃষ্ঠা")}</span>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={PAGES_MAX}
          value={pages}
          onChange={(e) => setPages(e.target.value)}
          aria-invalid={bad || undefined}
          placeholder="?"
          className={`${field.replace("w-full", "w-28")} shrink-0 text-right`}
        />
      </label>
      <Button type="submit" className="mt-4 w-full" disabled={bad || missing}>
        {t("Save", "সংরক্ষণ")}
      </Button>
    </form>
  );
}
