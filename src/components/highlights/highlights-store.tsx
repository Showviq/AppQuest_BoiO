"use client";

// My highlights (D-027), kept on this device until the backend (library.highlight). Every
// write is checked against src/lib/limits.ts: 400 characters and 60 words, a 500-character
// note, 50 per book, 30 an hour. The server will run the same checks.

import { createContext, useCallback, useContext, useEffect, useState } from "react";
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
import type { Highlight } from "@/lib/mock/highlights";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";

export type { Highlight };
export type NewHighlight = Pick<Highlight, "bookId" | "page" | "text" | "note" | "spoiler" | "source">;
/** Why a highlight was refused, in both languages. */
export type HighlightError = [string, string];

const KEY = "boio-highlights-v1";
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
    created: Date.now() - 3 * DAY,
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
  add: (h: NewHighlight) => HighlightError | Highlight;
  update: (id: string, patch: Partial<NewHighlight>) => HighlightError | null;
  remove: (id: string) => void;
};
const HighlightsCtx = createContext<Ctx | null>(null);

export function HighlightsProvider({ children }: { children: React.ReactNode }) {
  const [highlights, setHighlights] = useState<Highlight[]>(seed);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY);
      if (raw) setHighlights(JSON.parse(raw));
    } catch {}
    setReady(true);
  }, []);

  const persist = (next: Highlight[]) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    return next;
  };

  const add = useCallback(
    (h: NewHighlight) => {
      const clean: NewHighlight = { ...h, text: h.text.trim(), note: h.note?.trim() || undefined };
      const err = checkHighlight(clean, highlights);
      if (err) return err;
      const made: Highlight = { ...clean, id: `my-${Date.now().toString(36)}`, handle: "me", created: Date.now() };
      setHighlights((cur) => persist([made, ...cur]));
      return made;
    },
    [highlights],
  );

  const update = useCallback(
    (id: string, patch: Partial<NewHighlight>) => {
      const cur = highlights.find((x) => x.id === id);
      if (!cur) return null;
      const next = { ...cur, ...patch };
      const err = checkHighlight(next, highlights, id);
      if (err) return err;
      setHighlights((all) => persist(all.map((x) => (x.id === id ? next : x))));
      return null;
    },
    [highlights],
  );

  const remove = useCallback((id: string) => setHighlights((cur) => persist(cur.filter((x) => x.id !== id))), []);

  return <HighlightsCtx.Provider value={{ highlights, ready, add, update, remove }}>{children}</HighlightsCtx.Provider>;
}

export function useHighlights() {
  const ctx = useContext(HighlightsCtx);
  if (!ctx) throw new Error("useHighlights outside HighlightsProvider");
  return ctx;
}
