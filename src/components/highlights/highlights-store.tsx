"use client";

// My highlights (D-027, D-040). Signed in: library.highlight through /api/me/highlights (the screen
// updates first and goes back if the server refuses). Signed out: this device, sample data with the
// Demo label. Every write is checked against src/lib/limits.ts: 400 characters and 60 words, a
// 500-character note, 50 per book, 30 an hour; the server runs the same checks.
// Each highlight is public (default) or private; the last choice is remembered per device.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { meApi, newId, onMyState } from "@/components/me-data";
import { allHighlights, useReaders } from "@/components/social/readers-store";
import { useSocial } from "@/components/social/social-store";
import {
  HIGHLIGHT_MAX_CHARS,
  HIGHLIGHT_MAX_WORDS,
  HIGHLIGHT_NOTE_MAX,
  HIGHLIGHTS_PER_BOOK,
  RATE,
  fits,
  highlightTextOk,
  rateWait,
} from "@/lib/limits";
import { type Highlight, type HighlightVisibility, canSeeHighlight, friendHighlights } from "@/lib/mock/highlights";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";

export type { Highlight, HighlightVisibility };
export type NewHighlight = Pick<Highlight, "bookId" | "page" | "text" | "note" | "spoiler" | "source" | "visibility">;
/** Why a highlight was refused, in both languages. */
export type HighlightError = [string, string];

const KEY = "boio-highlights-v1";
/** The reader's last Public / Private choice, per device. */
const VIS_KEY = "boio-highlight-visibility";
const DAY = 86_400_000;

const seed = (): Highlight[] => [
  {
    id: "my-1",
    handle: "me",
    bookId: W.himu,
    page: 40,
    text: "হিমুর হলুদ পাঞ্জাবি — পকেট নেই, কারণ পকেটে কিছু রাখার দরকার নেই।",
    note: "প্রথম দেখা।",
    spoiler: false,
    source: "typed",
    visibility: "public",
    created: Date.now() - 1 * DAY,
  },
  {
    id: "my-2",
    handle: "me",
    bookId: W["pather-panchali"],
    page: 96,
    text: "দুর্গা ছুটিয়া চলিল কাশবনের দিকে।",
    spoiler: false,
    source: "scan",
    visibility: "private",
    created: Date.now() - 3 * DAY,
  },
  {
    id: "my-3",
    handle: "me",
    bookId: W["1984"],
    page: 82,
    text: "Freedom is the freedom to say that two plus two make four.",
    spoiler: false,
    source: "typed",
    visibility: "public",
    created: Date.now() - 6 * DAY,
  },
  {
    id: "my-4",
    handle: "me",
    bookId: W.himu,
    page: 77,
    text: "রাতের ঢাকা অন্য রকম, দিনের সঙ্গে তার কোনো মিল নেই।",
    note: "নিজের জন্য রাখলাম।",
    spoiler: false,
    source: "typed",
    visibility: "private",
    created: Date.now() - 9 * DAY,
  },
  {
    id: "my-5",
    handle: "me",
    bookId: W.feluda,
    page: 15,
    text: "মগজাস্ত্র — ফেলুদার একমাত্র অস্ত্র।",
    spoiler: false,
    source: "typed",
    visibility: "public",
    created: Date.now() - 14 * DAY,
  },
];

/** The checks every new or edited highlight passes (client now, server later). */
export function checkHighlight(h: NewHighlight, mine: Highlight[], editing?: string): HighlightError | null {
  if (!highlightTextOk(h.text))
    return [
      `Keep it short: ${HIGHLIGHT_MAX_CHARS} characters and ${HIGHLIGHT_MAX_WORDS} words at most.`,
      `ছোট রাখুন: সর্বোচ্চ ${HIGHLIGHT_MAX_CHARS} অক্ষর ও ${HIGHLIGHT_MAX_WORDS} শব্দ।`,
    ];
  if (h.note && !fits(h.note, HIGHLIGHT_NOTE_MAX)) return [`Note: ${HIGHLIGHT_NOTE_MAX} characters at most.`, `নোট: সর্বোচ্চ ${HIGHLIGHT_NOTE_MAX} অক্ষর।`];
  if (h.page !== undefined && (!Number.isInteger(h.page) || h.page < 1)) return ["Page must be a positive number.", "পৃষ্ঠা নম্বর ঠিক নয়।"];
  if (editing) return null;
  if (mine.filter((x) => x.bookId === h.bookId).length >= HIGHLIGHTS_PER_BOOK)
    return [`At most ${HIGHLIGHTS_PER_BOOK} highlights per book.`, `একটি বইয়ে সর্বোচ্চ ${HIGHLIGHTS_PER_BOOK}টি হাইলাইট।`];
  const wait = rateWait(
    mine.map((x) => x.created),
    RATE.highlights,
  );
  if (wait > 0) {
    const m = Math.ceil(wait / 60_000);
    return [`Too many highlights this hour. Try again in ${m} min.`, `এই ঘণ্টায় অনেক হাইলাইট হয়েছে। ${m} মিনিট পরে চেষ্টা করুন।`];
  }
  return null;
}

type Ctx = {
  highlights: Highlight[];
  ready: boolean;
  /** Signed in: highlights live in the database. */
  server: boolean;
  add: (h: NewHighlight) => HighlightError | Highlight;
  update: (id: string, patch: Partial<NewHighlight>) => HighlightError | null;
  remove: (id: string) => void;
  setVisibility: (id: string, v: HighlightVisibility) => void;
  /** Default for the next new highlight: the last choice on this device, else public. */
  lastVisibility: HighlightVisibility;
};
const HighlightsCtx = createContext<Ctx | null>(null);

export function HighlightsProvider({ children }: { children: React.ReactNode }) {
  const [highlights, setHighlights] = useState<Highlight[]>(seed);
  const [ready, setReady] = useState(false);
  const [lastVisibility, setLast] = useState<HighlightVisibility>("public");
  const [server, setServer] = useState(false);

  useEffect(
    () =>
      onMyState((s) => {
        setServer(true);
        setHighlights(s.highlights);
        setReady(true);
      }),
    [],
  );

  useEffect(() => {
    try {
      if (localStorage.getItem(VIS_KEY) === "private") setLast("private");
    } catch {}
  }, []);

  useEffect(() => {
    if (server) return;
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY);
      // Highlights saved before visibility existed are public (the database default).
      if (raw) setHighlights((JSON.parse(raw) as Highlight[]).map((h) => ({ ...h, visibility: h.visibility ?? "public" })));
    } catch {}
    // Signed in, my state arrives shortly and replaces the device copy; ready waits for it only briefly.
    const t = setTimeout(() => setReady(true), 400);
    return () => clearTimeout(t);
  }, [server]);

  const persist = (next: Highlight[]) => {
    if (server) return next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    return next;
  };

  const remember = (v: HighlightVisibility) => {
    setLast(v);
    try {
      localStorage.setItem(VIS_KEY, v);
    } catch {}
  };

  const add = useCallback(
    (h: NewHighlight) => {
      const clean: NewHighlight = { ...h, text: h.text.trim(), note: h.note?.trim() || undefined };
      const err = checkHighlight(clean, highlights);
      if (err) return err;
      const made: Highlight = { ...clean, id: server ? newId() : `my-${Date.now().toString(36)}`, handle: "me", created: Date.now() };
      setHighlights((cur) => persist([made, ...cur]));
      remember(made.visibility);
      if (server) void meApi("PUT", `/api/me/highlights/${made.id}`, made);
      return made;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [highlights, server],
  );

  const update = useCallback(
    (id: string, patch: Partial<NewHighlight>) => {
      const cur = highlights.find((x) => x.id === id);
      if (!cur) return null;
      const next = { ...cur, ...patch, text: (patch.text ?? cur.text).trim(), note: (patch.note ?? cur.note)?.trim() || undefined };
      const err = checkHighlight(next, highlights, id);
      if (err) return err;
      setHighlights((all) => persist(all.map((x) => (x.id === id ? next : x))));
      if (server) void meApi("PUT", `/api/me/highlights/${id}`, next);
      return null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [highlights, server],
  );

  const remove = useCallback(
    (id: string) => {
      setHighlights((cur) => persist(cur.filter((x) => x.id !== id)));
      if (server) void meApi("DELETE", `/api/me/highlights/${id}`);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [server],
  );
  const setVisibility = useCallback(
    (id: string, v: HighlightVisibility) => {
      setHighlights((cur) => persist(cur.map((x) => (x.id === id ? { ...x, visibility: v } : x))));
      const h = highlights.find((x) => x.id === id);
      if (server && h) void meApi("PUT", `/api/me/highlights/${id}`, { ...h, visibility: v });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [highlights, server],
  );

  return (
    <HighlightsCtx.Provider value={{ highlights, ready, server, add, update, remove, setVisibility, lastVisibility }}>{children}</HighlightsCtx.Provider>
  );
}

export function useHighlights() {
  const ctx = useContext(HighlightsCtx);
  if (!ctx) throw new Error("useHighlights outside HighlightsProvider");
  return ctx;
}

/** Shown to others: public only (Browse, the book page, Activity, a profile seen by others). */
export const isPublic = (h: Highlight) => h.visibility === "public";

/**
 * Highlights I may see: mine (all, private included) and other readers' that pass
 * canSeeHighlight (public; a private account's only when I follow them).
 */
export function useVisibleHighlights() {
  const { highlights, ready, server } = useHighlights();
  const { stateOf } = useSocial();
  useReaders();
  // Signed in: other readers' public highlights from the database (privacy and blocks applied there).
  const others = server ? allHighlights() : friendHighlights.filter((h) => canSeeHighlight(h, stateOf));
  return { mine: highlights, others, ready };
}

/** One highlight by id, if I may see it (undefined while my store is still loading). */
export function useHighlight(id: string) {
  const { mine, others, ready } = useVisibleHighlights();
  const h = mine.find((x) => x.id === id) ?? others.find((x) => x.id === id);
  return { h, ready };
}
