"use client";

// Home order (D-027, docs/app/screens.md): personal and varied; every feature has a section (D-059). Taps inside a section
// move it up; "Show less" sends it to the end. Stored per device. Two cover rails never touch.

import { useCallback, useEffect, useState } from "react";

export type SectionId =
  | "friends"
  | "picked"
  | "new"
  | "classics"
  | "popular"
  | "highlight"
  | "reviews"
  | "pieces"
  | "botw"
  | "events"
  | "season"
  | "magazine"
  | "shelves"
  | "characters"
  | "poll";

/** rail = row of covers/tiles; the rest break the rhythm. Highlights and reviews are rails of
 * quote / review cards (one card at a time), not cover rails, so they may sit together. */
export const KIND: Record<SectionId, "rail" | "card" | "strip" | "quote"> = {
  friends: "strip",
  picked: "rail",
  new: "rail",
  classics: "card",
  popular: "rail",
  highlight: "quote",
  reviews: "quote",
  pieces: "quote",
  botw: "card",
  events: "card",
  season: "card",
  magazine: "card",
  shelves: "rail",
  characters: "strip",
  poll: "card",
};

// New books then New from following (D-059); Picked follows, so no two cover rails touch.
export const DEFAULT_ORDER: SectionId[] = ["new", "friends", "picked", "poll", "classics", "highlight", "popular", "characters", "reviews", "botw", "pieces", "events", "season", "magazine", "shelves"];
/** New readers (empty library): what is new, New from following and popular picks first (D-059), then the rest of Boi-O. */
export const STARTER_ORDER: SectionId[] = ["new", "friends", "picked", "classics", "highlight", "botw", "characters", "reviews", "popular", "poll", "pieces", "magazine", "events", "season", "shelves"];
/** Home's middle column is a short summary of every feature (D-059): every section can show. */
export const MAX_SECTIONS = DEFAULT_ORDER.length;

const KEY = "boio-home-v1";
type Prefs = { taps: Partial<Record<SectionId, number>>; less: SectionId[] };

/** Order the available sections: base order, boosted by use, "less" last, rails kept apart. */
export function arrange(available: SectionId[], prefs: Prefs, starter: boolean): SectionId[] {
  const base = starter ? STARTER_ORDER : DEFAULT_ORDER;
  const score = (id: SectionId) => {
    const i = base.indexOf(id);
    const rank = (i < 0 ? base.length : i) * 10;
    const boost = Math.min(prefs.taps[id] ?? 0, 10) * 4;
    return rank - boost + (prefs.less.includes(id) ? 1000 : 0);
  };
  const list = available.filter((id) => !starter || base.includes(id)).sort((a, b) => score(a) - score(b));
  // Rhythm: if two rails meet, pull the next non-rail up between them.
  for (let i = 1; i < list.length; i++) {
    if (KIND[list[i]] === "rail" && KIND[list[i - 1]] === "rail") {
      const j = list.findIndex((id, k) => k > i && KIND[id] !== "rail");
      if (j > 0) list.splice(i, 0, ...list.splice(j, 1));
    }
  }
  return list.slice(0, MAX_SECTIONS);
}

export function useHomePrefs() {
  const [prefs, setPrefs] = useState<Prefs>({ taps: {}, less: [] });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setPrefs({ taps: {}, less: [], ...JSON.parse(raw) });
    } catch {}
    setReady(true);
  }, []);
  const save = useCallback((f: (p: Prefs) => Prefs) => {
    setPrefs((cur) => {
      // Start from storage: tap() writes there directly (taps count without re-ordering now).
      let base = cur;
      try {
        const raw = localStorage.getItem(KEY);
        if (raw) base = { taps: {}, less: [], ...JSON.parse(raw) };
      } catch {}
      const next = f(base);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);
  return {
    prefs,
    ready,
    /** Counted once per tap; the order updates on the next visit (no jumping while reading). */
    tap: (id: SectionId) => {
      try {
        const raw = localStorage.getItem(KEY);
        const p: Prefs = raw ? { taps: {}, less: [], ...JSON.parse(raw) } : { taps: {}, less: [] };
        p.taps[id] = (p.taps[id] ?? 0) + 1;
        localStorage.setItem(KEY, JSON.stringify(p));
      } catch {}
    },
    showLess: (id: SectionId) => save((p) => ({ ...p, less: [...new Set([...p.less, id])] })),
    undoLess: (id: SectionId) => save((p) => ({ ...p, less: p.less.filter((x) => x !== id) })),
    reset: () => save(() => ({ taps: {}, less: [] })),
  };
}
