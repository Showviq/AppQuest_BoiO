"use client";

// My books on this screen: signed in from PostgreSQL (GET /api/me/state, PUT /api/me/library/<id>), signed
// out from this browser (D-060). What a tap does is decided in lib/reading.ts (docs/14-reading-model.md);
// screens use useReading() (components/library/use-reading.ts), which adds the message and Undo.

import { capsOf } from "@/lib/book-types";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ensureBooks } from "@/components/book-loader";
import { deviceBooks, saveDeviceBooks } from "@/components/device-copy";
import { guestMay } from "@/components/guest-gate";
import { useT } from "@/components/i18n";
import { loadMyState, meApi, newId, onMyState, reloadMyState } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { useToast } from "@/components/toast";
import { dayNumber } from "@/lib/dates";
import { copyPages } from "@/lib/editions";
import { migrateBookIds } from "@/lib/migrate-book-ids";
import { books, getBook } from "@/lib/mock-data";
import type { Entry, EntryStatus, MyLog, Note, Session } from "@/lib/reader-data";
import { keep, type BookState, type Step, difference, hasRead, lastProgress, stop } from "@/lib/reading";

export type { Entry, EntryStatus, MyLog, Note, Session };

// `shelf` is the reading STATUS (Letterboxd model, D-018; D-027): exactly one of
// Reading, Reading list ("want"), Read or Not finished ("dnf"). "none" keeps a book that
// has other data (owned, notes, a rating) but no status. User collections live in useShelves().
// A Reading book with no progress for STILL_READING_AFTER_DAYS gets a gentle "Still reading?"
// prompt; at NOT_FINISHED_AFTER_DAYS it moves to Not finished on load (notice + undo).
export type Shelf = "want" | "reading" | "read" | "dnf";
export const shelfLabels: Record<Shelf, string> = {
  reading: "Reading",
  want: "Reading list",
  read: "Read",
  dnf: "Not finished",
};
export const shelfLabelsBn: Record<Shelf, string> = {
  reading: "পড়ছি",
  want: "পড়ার তালিকা",
  read: "পড়েছি",
  dnf: "অসমাপ্ত",
};
/** Bilingual status label: statusLabel(entry.shelf, t). */
export const statusLabel = (s: EntryStatus, t: (en: string, bn: string) => string) =>
  s === "none" ? "" : t(shelfLabels[s], shelfLabelsBn[s]);
export const shelfOrder: Shelf[] = ["reading", "want", "read", "dnf"];
/** Days without progress before "Still reading?" is asked (D-027, owner revision). */
export const STILL_READING_AFTER_DAYS = 30;
/** Days without progress before a Reading book moves to Not finished by itself. */
export const NOT_FINISHED_AFTER_DAYS = 60;

export type Ownership = "owned" | "forSale";
export const ownershipLabels: Record<Ownership, string> = {
  owned: "Owned",
  forSale: "For sale",
};

type Library = Record<string, Entry>;

/** Read at least once, whatever its status says now (re-reading, on the list again). */
export const isRead = (e?: Entry) => hasRead(e);
export const inReadingList = (e?: Entry) => e?.shelf === "want";
export const isReading = (e?: Entry) => e?.shelf === "reading";
export const isNotFinished = (e?: Entry) => e?.shelf === "dnf";
export const isOwned = (e?: Entry) => Boolean(e?.owned);

const DAY = 86_400_000;

/** A Reading book idle long enough to ask "Still reading?" (but not yet moved). */
export const askStillReading = (e: Entry, now = Date.now()) =>
  e.shelf === "reading" && now - lastProgress(e, now) >= STILL_READING_AFTER_DAYS * DAY;
const idleTooLong = (e: Entry, now: number) => e.shelf === "reading" && now - lastProgress(e, now) >= NOT_FINISHED_AFTER_DAYS * DAY;

const stateOf = (d: Mine, bookId: string): BookState => ({ entry: d.library[bookId], logs: d.logs.filter((l) => l.bookId === bookId) });

type Mine = { library: Library; logs: MyLog[] };
/** One change to one book: a rule of lib/reading.ts, given its state and the moment. */
export type Act = (s: BookState, step: Step) => BookState;

type Ctx = {
  library: Library;
  /** My readings of every book, newest first; some carry my review (docs/14-reading-model.md). */
  logs: MyLog[];
  /**
   * Run a rule on one book, show and save the result. Returns Undo, which puts the book back as it was
   * (false when it changed again since). `total`: pages in the copy on screen, when the caller knows better.
   * `then` runs once it has taken effect, with the book as it was: a tap can wait for my books to load or
   * for "Save on this device", and must not say "Saved" before that.
   */
  act: (bookId: string, rule: Act, total?: number, then?: (before: BookState) => void) => () => boolean;
  /** Facts beside the reading: owned, for sale, favourite, which copy. */
  set: (bookId: string, patch: Pick<Partial<Entry>, "owned" | "forSale" | "favourite" | "editionId" | "pages" | "page">) => void;
  /** Books the app just moved to Not finished (this load); cleared by dismissNotices. */
  notices: { bookId: string; undo: () => boolean }[];
  dismissNotices: () => void;
};
const LibraryCtx = createContext<Ctx | null>(null);

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const t = useT();
  const toast = useToast();
  const [mine, setMine] = useState<Mine>({ library: {}, logs: [] });
  const [notices, setNotices] = useState<Ctx["notices"]>([]);
  // Latest value, so each change is computed once (not inside a React updater, which may run twice).
  const latest = useRef<Mine>({ library: {}, logs: [] });
  const signedIn = useRef(false);
  // Saves go out one at a time: two quick taps must not reach the server in the wrong order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  // Taps made before my books arrived wait for them: run on an empty library, they would be overwritten.
  const loaded = useRef(false);
  const early = useRef<(() => void)[]>([]);

  const show = useCallback((next: Mine) => {
    latest.current = next;
    setMine(next);
  }, []);

  const put = useCallback(
    (bookId: string, to: BookState) => {
      const change = difference(stateOf(latest.current, bookId), to);
      if (!change) return;
      const library = { ...latest.current.library };
      if (to.entry) library[bookId] = to.entry;
      else delete library[bookId];
      show({ library, logs: [...to.logs, ...latest.current.logs.filter((l) => l.bookId !== bookId)].sort((a, b) => b.created - a.created) });
      if (!signedIn.current) return saveDeviceBooks(latest.current);
      queue.current = queue.current.then(async () => {
        const r = await meApi("PUT", `/api/me/library/${encodeURIComponent(bookId)}`, change);
        if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      });
    },
    [show, toast, t],
  );

  const act = useCallback<Ctx["act"]>(
    (bookId, rule, total, then) => {
      let before: BookState | null = null;
      let after: BookState | null = null;
      const run = () => {
        const s = stateOf(latest.current, bookId);
        const pages = total ?? copyPages(s.entry, { pages: getBook(bookId)?.pages ?? 0 });
        const next = rule(s, { bookId, now: Date.now(), newId, total: pages });
        put(bookId, next);
        before = s;
        after = next;
        then?.(s);
      };
      if (!loaded.current) {
        early.current.push(run);
        // The load failed (offline): try again for this tap, and say so if it fails again.
        if (signedIn.current)
          void loadMyState()
            .then((s) => s ?? reloadMyState())
            .then((s) => {
              if (s || loaded.current || !early.current.length) return;
              early.current = [];
              toast(t("Not saved. Check your connection.", "সংরক্ষিত হয়নি। ইন্টারনেট সংযোগ দেখুন।"), "error");
            });
      } else if (guestMay("mine", run)) run();
      return () => {
        if (!before || !after || difference(after, stateOf(latest.current, bookId))) return false;
        put(bookId, before);
        return true;
      };
    },
    [put, toast, t],
  );

  /** First load: the server's library (signed in) or this browser's (guest); then the Not finished rule. */
  const begin = useCallback(
    (mine: Mine) => {
      show(mine);
      loaded.current = true;
      const waiting = early.current.splice(0);
      if (waiting.length && guestMay("mine", () => waiting.forEach((f) => f()))) waiting.forEach((f) => f());
      const now = Date.now();
      const idle = () => Object.entries(latest.current.library).filter(([, e]) => idleTooLong(e, now)).map(([bookId]) => bookId);
      // Once their titles and types are here: a sacred text is never "Not finished" (lib/book-types.ts `shared`).
      if (idle().length)
        void ensureBooks(idle()).finally(() => {
          const moved = idle().filter((bookId) => capsOf(getBook(bookId)?.type).shared).map((bookId) => {
            const undo = act(bookId, (s, c) => stop(s, c, true));
            // Undo also starts the 60 days again, or the next visit would move it once more.
            return { bookId, undo: () => undo() && (act(bookId, keep), true) };
          });
          if (moved.length) setNotices(moved);
        });
      // Books first seen on this device: fetch their cards, then show them. The demo books too, for
      // their catalog covers (Home's rails).
      void ensureBooks([...Object.keys(mine.library), ...mine.logs.map((l) => l.bookId), ...books.map((b) => b.id)]).then((added) => added && setMine({ ...latest.current }));
    },
    [act, show],
  );

  // By reference: another language makes a new `begin`, and starting again would show the books as they first arrived.
  const first = useRef(begin);
  first.current = begin;

  useEffect(() => {
    if (me === undefined) return;
    signedIn.current = !!me;
    loaded.current = false;
    if (me) {
      void loadMyState();
      let fresh = true;
      return onMyState((s) => {
        if (fresh) {
          fresh = false;
          first.current({ library: s.library, logs: s.logs });
        } else show({ library: s.library, logs: s.logs }); // after a refused write: back to what the server holds
      });
    }
    migrateBookIds();
    first.current(deviceBooks());
  }, [me, show]);

  const dismissNotices = useCallback(() => setNotices([]), []);

  const set = useCallback<Ctx["set"]>(
    (bookId, patch) => {
      act(bookId, (s, c) => {
        const e: Entry = { ...(s.entry ?? { shelf: "none", page: 0 }), ...patch, updated: c.now };
        // Setting a flag off on a book that holds nothing else takes it out of the library.
        const holds = e.shelf !== "none" || e.readBefore || e.owned || e.forSale || e.favourite || e.rating || e.editionId || e.pages || e.notes?.length || e.sessions?.length;
        return { ...s, entry: holds ? e : undefined };
      });
    },
    [act],
  );

  return <LibraryCtx.Provider value={{ ...mine, act, set, notices, dismissNotices }}>{children}</LibraryCtx.Provider>;
}

export function useLibrary() {
  const ctx = useContext(LibraryCtx);
  if (!ctx) throw new Error("useLibrary outside LibraryProvider");
  return ctx;
}

/** All days read across the library, newest first. */
export function allSessions(library: Library) {
  return Object.entries(library)
    .flatMap(([bookId, e]) => (e.sessions ?? []).map((s) => ({ bookId, ...s })))
    .sort((a, b) => b.date - a.date);
}

/** Consecutive days (ending today or yesterday) with something read. */
export function readingStreak(library: Library) {
  const days = new Set(allSessions(library).map((s) => dayNumber(s.date)));
  let d = dayNumber();
  if (!days.has(d)) d -= 1;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  return n;
}
