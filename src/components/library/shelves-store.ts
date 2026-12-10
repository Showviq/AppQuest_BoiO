"use client";

// Shelves = Letterboxd lists (D-018): user-made, public (discoverable) or private.
// Separate from reading status (Read / Reading / Reading list live in library-store).
// Per-browser (localStorage) until the backend exists. Fields added later are optional
// so data saved under the same key keeps loading.

import { useCallback, useEffect, useRef, useState } from "react";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";

export type CustomShelf = {
  id: string;
  name: string;
  description?: string;
  /** Public: anyone can find it. Private: only you. */
  isPublic: boolean;
  color: string;
  coverBookId?: string;
  bookIds: string[];
};

// Kantha thread colours; white text and covers read well on all of them.
export const shelfColors = ["#2e3192", "#b4235a", "#0f766e", "#9a6500", "#5e2a84", "#c4672f", "#12143a"];

const KEY = "boio-shelves-v1";
const seed: CustomShelf[] = [
  { id: "s1", name: "বর্ষার বই", description: "Rainy afternoon reads.", isPublic: true, color: "#2c5866", coverBookId: W["padma-nadir-majhi"], bookIds: [W["padma-nadir-majhi"], W["pather-panchali"], W["hajar-bochor"]] },
  { id: "s2", name: "Detectives I love", isPublic: true, color: "#3b2a4a", bookIds: [W.feluda, W["misir-ali"]] },
  { id: "s3", name: "Gift ideas", isPublic: false, color: "#b08d3c", bookIds: [W.gitanjali, W.alchemist] },
];

export function useShelves() {
  const [shelves, setShelves] = useState<CustomShelf[]>(seed);
  const [ready, setReady] = useState(false);
  // Latest value, so writes hit storage synchronously (callers may navigate right after).
  const latest = useRef(seed);

  useEffect(() => {
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY);
      const parsed: unknown = raw ? JSON.parse(raw) : null;
      if (Array.isArray(parsed)) {
        latest.current = parsed as CustomShelf[];
        setShelves(latest.current);
      }
    } catch {}
    setReady(true);
  }, []);

  const save = useCallback((fn: (s: CustomShelf[]) => CustomShelf[]) => {
    const next = fn(latest.current);
    latest.current = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    setShelves(next);
  }, []);

  const create = (s: Omit<CustomShelf, "id">) => {
    // Stable, unique id: used in /shelves/<id> and shared /shelf/<id> links.
    const id = `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    save((all) => [...all, { ...s, id }]);
    return id;
  };
  const update = (id: string, patch: Partial<Omit<CustomShelf, "id">>) =>
    save((all) => all.map((s) => (s.id === id ? { ...s, ...patch, id } : s)));
  const remove = (id: string) => save((all) => all.filter((s) => s.id !== id));
  const get = (id: string) => shelves.find((s) => s.id === id);

  return { shelves, ready, create, update, remove, get };
}
