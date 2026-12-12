"use client";

// The reader's library. Signed in: PostgreSQL (library.entry, sessions, notes) through /api/me/*;
// this store keeps the rules (statuses, Not finished, progress) and sends each book's new state.
// Signed out: this browser's storage with sample books (the page carries the Demo label).

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useMe } from "@/components/me-store";
import { loadMyState, meApi, onMyState } from "@/components/me-data";
import { ensureBooks } from "@/components/book-loader";
import { useT } from "@/components/i18n";
import { useToast } from "@/components/toast";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";
import type { Entry, EntryStatus, Note, Session } from "@/lib/reader-data";

export type { Entry, EntryStatus, Note, Session };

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

export const isRead = (e?: Entry) => e?.shelf === "read";
export const inReadingList = (e?: Entry) => e?.shelf === "want";
export const isReading = (e?: Entry) => e?.shelf === "reading";
export const isNotFinished = (e?: Entry) => e?.shelf === "dnf";
export const isOwned = (e?: Entry) => Boolean(e?.owned);

const hasData = (e: Entry) =>
  Boolean(e.owned || e.forSale || e.favourite || e.rating || e.review || e.notes?.length || e.sessions?.length);

/** Leave a status: drop the entry unless it holds other data, else keep it with no status. */
function clearStatus(lib: Library, bookId: string, dropRating = true): Library {
  const prev = lib[bookId];
  const next = { ...lib };
  if (!prev) return next;
  const kept: Entry = { ...prev, shelf: "none", rating: dropRating ? undefined : prev.rating, updated: Date.now() };
  if (hasData(kept)) next[bookId] = kept;
  else delete next[bookId];
  return next;
}

/** Old statuses (v1/v2 before D-018 simplification) mapped onto the three that remain. */
function migrate(raw: Record<string, Omit<Entry, "shelf"> & { shelf: string }>): Library {
  const out: Library = {};
  for (const [id, e] of Object.entries(raw)) {
    const s = e.shelf;
    const shelf: EntryStatus =
      s === "rereading" || s === "onhold"
        ? "reading"
        : s === "wishlist"
          ? "want"
          : s === "abandoned"
            ? "dnf"
            : s === "reading" || s === "want" || s === "read" || s === "dnf"
              ? s
              : "none";
    const next = { ...e, shelf };
    if (shelf !== "none" || hasData(next)) out[id] = next;
  }
  return out;
}

const KEY = "boio-library-v2";
const OLD_KEY = "boio-library-v1";
const DAY = 86_400_000;
const isTime = (n?: number) => typeof n === "number" && n > 1e12;

/** When progress last moved: progressAt, else the newest session, else the last update. */
export function lastProgress(e: Entry): number {
  if (isTime(e.progressAt)) return e.progressAt!;
  const s = Math.max(0, ...(e.sessions ?? []).map((x) => x.date));
  if (s > 0) return s;
  return isTime(e.updated) ? e.updated : Date.now();
}

/** A Reading book idle long enough to ask "Still reading?" (but not yet moved). */
export const askStillReading = (e: Entry, now = Date.now()) =>
  e.shelf === "reading" && now - lastProgress(e) >= STILL_READING_AFTER_DAYS * DAY;

/** Reading books idle for NOT_FINISHED_AFTER_DAYS → Not finished. Returns the moved ids. */
function autoNotFinished(lib: Library, now = Date.now()): { lib: Library; moved: string[] } {
  const moved: string[] = [];
  const next = { ...lib };
  for (const [id, e] of Object.entries(lib)) {
    if (e.shelf !== "reading") continue;
    if (now - lastProgress(e) < NOT_FINISHED_AFTER_DAYS * DAY) continue;
    next[id] = { ...e, shelf: "dnf", autoNotFinishedAt: now, updated: now };
    moved.push(id);
  }
  return { lib: moved.length ? next : lib, moved };
}
// Seed timestamps are relative to "now" at load so the demo streak looks alive.
const ago = (d: number) => Date.now() - d * DAY;

function makeSeed(): Library {
  return {
    [W.himu]: {
      shelf: "reading",
      page: 58,
      owned: true,
      updated: 3,
      sessions: [
        { date: ago(0), pages: 12, minutes: 20 },
        { date: ago(1), pages: 18, minutes: 30 },
        { date: ago(2), pages: 10, minutes: 15 },
      ],
      notes: [{ date: ago(1), page: 40, text: "হিমুর হলুদ পাঞ্জাবি — প্রথম দেখা।" }],
    },
    [W["pather-panchali"]]: {
      shelf: "reading",
      page: 112,
      owned: true,
      updated: 2,
      sessions: [
        { date: ago(3), pages: 30, minutes: 45 },
        { date: ago(4), pages: 22, minutes: 35 },
        { date: ago(6), pages: 25, minutes: 40 },
      ],
    },
    [W.feluda]: { shelf: "read", page: 128, rating: 4.5, favourite: true, owned: true, updated: 1, sessions: [{ date: ago(20), pages: 128, minutes: 180 }] },
    [W["1984"]]: { shelf: "read", page: 328, rating: 5, owned: true, forSale: true, updated: 1, sessions: [{ date: ago(50), pages: 328, minutes: 420 }] },
    [W.gitanjali]: { shelf: "want", page: 0, updated: 0 },
    [W.alchemist]: { shelf: "want", page: 0, updated: 0 },
    [W.srikanta]: { shelf: "none", page: 0, owned: true, updated: 0 },
    [W.lalsalu]: { shelf: "want", page: 0, owned: true, updated: 0 },
    // Idle 5 weeks: "Still reading?" prompt. Idle 2 months: moves to Not finished on first load.
    [W.dipu]: { shelf: "reading", page: 30, updated: 0, sessions: [{ date: ago(35), pages: 30, minutes: 40 }] },
    [W["padma-nadir-majhi"]]: { shelf: "reading", page: 46, updated: 0, sessions: [{ date: ago(65), pages: 46, minutes: 70 }] },
  };
}

type Ctx = {
  library: Library;
  set: (bookId: string, patch: Partial<Entry>) => void;
  remove: (bookId: string) => void;
  logSession: (bookId: string, s: Session) => void;
  addNote: (bookId: string, n: Note) => void;
  /** One-tap Read. Marking read leaves the Reading list; `pages` sets progress to the end. */
  toggleRead: (bookId: string, pages?: number) => void;
  /** One-tap Reading list (status "want"). */
  toggleReadingList: (bookId: string) => void;
  /** One-tap Reading (currently reading). Starting a book already Read begins again at page 0. */
  toggleReading: (bookId: string) => void;
  /** Quick progress: add pages (logged as a session). Reaching `total` marks it Read. */
  addPages: (bookId: string, pages: number, total: number) => void;
  /** "I own a copy". Works without a status. */
  setOwned: (bookId: string, owned: boolean) => void;
  /** Rate 0.5–5 (0 clears). A rating marks the book Read (and so off the Reading list). */
  rate: (bookId: string, rating: number, pages?: number) => void;
  /** Mark Not finished by hand. */
  markNotFinished: (bookId: string) => void;
  /** Back to Reading (the one-tap undo for an automatic move); progress clock restarts. */
  resumeReading: (bookId: string) => void;
  /** Books the app just moved to Not finished (this load); cleared by dismissNotices. */
  notices: string[];
  dismissNotices: () => void;
};
const LibraryCtx = createContext<Ctx | null>(null);

/** The fields the server stores for one entry (notes and sessions are sent on their own). */
const entryBody = (e: Entry) => ({
  shelf: e.shelf,
  page: e.page,
  rating: e.rating ?? null,
  favourite: !!e.favourite,
  owned: !!e.owned,
  forSale: !!e.forSale,
  progressAt: e.progressAt ?? null,
  autoNotFinishedAt: e.autoNotFinishedAt ?? null,
  editionId: e.editionId ?? null,
});

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const t = useT();
  const toast = useToast();
  const [library, setLibrary] = useState<Library>({});
  const [notices, setNotices] = useState<string[]>([]);
  // Latest value, so each change is computed once (not inside a React updater, which may run twice).
  const latest = useRef<Library>({});
  const signedIn = useRef(false);

  /** Push one book's new state to the server (signed in) or this browser (guest). */
  const sync = useCallback(
    (bookId: string, extra?: { session?: Session; note?: Note }) => {
      if (!signedIn.current) {
        try {
          localStorage.setItem(KEY, JSON.stringify(latest.current));
        } catch {}
        return;
      }
      const e = latest.current[bookId];
      const path = `/api/me/library/${encodeURIComponent(bookId)}`;
      void (async () => {
        const r = e ? await meApi("PUT", path, entryBody(e)) : await meApi("DELETE", path);
        if (r.ok && extra?.session) await meApi("POST", `${path}/sessions`, extra.session);
        if (r.ok && extra?.note) await meApi("POST", `${path}/notes`, extra.note);
        if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      })();
    },
    [toast, t],
  );

  const commit = useCallback(
    (bookId: string, next: Library, extra?: { session?: Session; note?: Note }) => {
      if (next === latest.current) return;
      latest.current = next;
      setLibrary(next);
      sync(bookId, extra);
    },
    [sync],
  );

  /** First load: the server's library (signed in) or this browser's (guest); then the Not finished rule. */
  const start = useCallback(
    (loaded: Library) => {
      const { lib, moved } = autoNotFinished(loaded);
      latest.current = lib;
      setLibrary(lib);
      if (moved.length) {
        setNotices(moved);
        for (const id of moved) sync(id);
      }
      // Books first seen on this device: fetch their cards, then show them.
      void ensureBooks(Object.keys(lib)).then((added) => added && setLibrary({ ...latest.current }));
    },
    [sync],
  );

  useEffect(() => {
    if (me === undefined) return;
    signedIn.current = !!me;
    if (me) {
      void loadMyState();
      let first = true;
      return onMyState((s) => {
        if (first) {
          first = false;
          start(s.library);
        } else {
          latest.current = s.library; // after a refused write: back to what the server holds
          setLibrary(s.library);
        }
      });
    }
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
      start(raw ? migrate(JSON.parse(raw)) : makeSeed()); // v1 entries are a subset of v2
    } catch {
      start(makeSeed());
    }
  }, [me, start]);

  const change = useCallback(
    (bookId: string, fn: (lib: Library) => Library, extra?: { session?: Session; note?: Note }) => commit(bookId, fn(latest.current), extra),
    [commit],
  );

  const markNotFinished = useCallback(
    (bookId: string) =>
      change(bookId, (lib) => {
        const prev = lib[bookId] ?? { shelf: "dnf" as Shelf, page: 0, updated: 0 };
        return { ...lib, [bookId]: { ...prev, shelf: "dnf", autoNotFinishedAt: undefined, updated: Date.now() } };
      }),
    [change],
  );

  const resumeReading = useCallback(
    (bookId: string) =>
      change(bookId, (lib) => {
        const prev = lib[bookId];
        if (!prev) return lib;
        const now = Date.now();
        return { ...lib, [bookId]: { ...prev, shelf: "reading", progressAt: now, autoNotFinishedAt: undefined, updated: now } };
      }),
    [change],
  );

  const dismissNotices = useCallback(() => setNotices([]), []);

  const set = useCallback(
    (bookId: string, patch: Partial<Entry>) =>
      change(bookId, (lib) => {
        const prev = lib[bookId] ?? { shelf: "want" as Shelf, page: 0, updated: 0 };
        const moved = (patch.page !== undefined && patch.page !== prev.page) || (patch.shelf === "reading" && prev.shelf !== "reading");
        const clock = moved ? { progressAt: Date.now(), autoNotFinishedAt: undefined } : {};
        return { ...lib, [bookId]: { ...prev, ...patch, ...clock, updated: Date.now() } };
      }),
    [change],
  );

  const remove = useCallback(
    (bookId: string) =>
      change(bookId, (lib) => {
        if (!lib[bookId]) return lib;
        const next = { ...lib };
        delete next[bookId];
        return next;
      }),
    [change],
  );

  const logSession = useCallback(
    (bookId: string, s: Session) =>
      change(
        bookId,
        (lib) => {
          const prev = lib[bookId] ?? { shelf: "reading" as Shelf, page: 0, updated: 0 };
          return { ...lib, [bookId]: { ...prev, sessions: [...(prev.sessions ?? []), s], progressAt: Date.now(), updated: Date.now() } };
        },
        { session: s },
      ),
    [change],
  );

  const addNote = useCallback(
    (bookId: string, n: Note) =>
      change(
        bookId,
        (lib) => {
          const prev = lib[bookId] ?? { shelf: "reading" as Shelf, page: 0, updated: 0 };
          return { ...lib, [bookId]: { ...prev, notes: [...(prev.notes ?? []), n], updated: Date.now() } };
        },
        { note: n },
      ),
    [change],
  );

  const toggleRead = useCallback(
    (bookId: string, pages?: number) =>
      change(bookId, (lib) => {
        const prev = lib[bookId];
        if (prev?.shelf === "read") return clearStatus(lib, bookId);
        const base = prev ?? { shelf: "read" as Shelf, page: 0, updated: 0 };
        return { ...lib, [bookId]: { ...base, shelf: "read", page: pages ?? base.page, updated: Date.now() } };
      }),
    [change],
  );

  const toggleReadingList = useCallback(
    (bookId: string) =>
      change(bookId, (lib) => {
        const prev = lib[bookId];
        if (prev?.shelf === "want") return clearStatus(lib, bookId);
        const base = prev ?? { shelf: "want" as Shelf, page: 0, updated: 0 };
        return { ...lib, [bookId]: { ...base, shelf: "want", updated: Date.now() } };
      }),
    [change],
  );

  const toggleReading = useCallback(
    (bookId: string) =>
      change(bookId, (lib) => {
        const prev = lib[bookId];
        if (prev?.shelf === "reading") return clearStatus(lib, bookId, false);
        const base = prev ?? { shelf: "reading" as Shelf, page: 0, updated: 0 };
        const page = base.shelf === "read" ? 0 : base.page;
        const now = Date.now();
        return { ...lib, [bookId]: { ...base, shelf: "reading", page, progressAt: now, autoNotFinishedAt: undefined, updated: now } };
      }),
    [change],
  );

  const addPages = useCallback(
    (bookId: string, pages: number, total: number) => {
      const prev = latest.current[bookId] ?? { shelf: "reading" as Shelf, page: 0, updated: 0 };
      const page = Math.min(total, prev.page + pages);
      const added = page - prev.page;
      if (added <= 0) return;
      const now = Date.now();
      const session = { date: now, pages: added, minutes: Math.max(1, Math.round(added * 1.5)) };
      change(
        bookId,
        (lib) => ({
          ...lib,
          [bookId]: {
            ...prev,
            page,
            shelf: page >= total ? "read" : "reading",
            sessions: [...(prev.sessions ?? []), session],
            progressAt: now,
            autoNotFinishedAt: undefined,
            updated: now,
          },
        }),
        { session },
      );
    },
    [change],
  );

  const setOwned = useCallback(
    (bookId: string, owned: boolean) =>
      change(bookId, (lib) => {
        const prev = lib[bookId];
        if (!prev && !owned) return lib;
        const next: Entry = { ...(prev ?? { shelf: "none" as EntryStatus, page: 0, updated: 0 }), owned, updated: Date.now() };
        const copy = { ...lib };
        if (next.shelf === "none" && !hasData(next)) delete copy[bookId];
        else copy[bookId] = next;
        return copy;
      }),
    [change],
  );

  const rate = useCallback(
    (bookId: string, rating: number, pages?: number) =>
      change(bookId, (lib) => {
        if (!rating && !lib[bookId]) return lib;
        const prev = lib[bookId] ?? { shelf: "read" as Shelf, page: 0, updated: 0 };
        if (!rating) return { ...lib, [bookId]: { ...prev, rating: undefined, updated: Date.now() } };
        return { ...lib, [bookId]: { ...prev, rating, shelf: "read", page: pages ?? prev.page, updated: Date.now() } };
      }),
    [change],
  );

  return (
    <LibraryCtx.Provider value={{ library, set, remove, logSession, addNote, toggleRead, toggleReadingList, toggleReading, addPages, setOwned, rate, markNotFinished, resumeReading, notices, dismissNotices }}>
      {children}
    </LibraryCtx.Provider>
  );
}

export function useLibrary() {
  const ctx = useContext(LibraryCtx);
  if (!ctx) throw new Error("useLibrary outside LibraryProvider");
  return ctx;
}

/** All sessions across the library, newest first. */
export function allSessions(library: Library) {
  return Object.entries(library)
    .flatMap(([bookId, e]) => (e.sessions ?? []).map((s) => ({ bookId, ...s })))
    .sort((a, b) => b.date - a.date);
}

/** Consecutive days (ending today or yesterday) with at least one session. */
export function readingStreak(library: Library) {
  const days = new Set(allSessions(library).map((s) => Math.floor(s.date / DAY)));
  let d = Math.floor(Date.now() / DAY);
  if (!days.has(d)) d -= 1;
  let n = 0;
  while (days.has(d)) {
    n++;
    d--;
  }
  return n;
}
