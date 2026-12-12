"use client";

// Shelves = Letterboxd lists (D-018): user-made, public (discoverable) or private.
// Separate from reading status (Read / Reading / Reading list live in library-store).
// Signed in: PostgreSQL (social.shelf) through /api/me/shelves; the browser sends the whole shelf.
// Signed out: this browser's storage with sample shelves (pages carry the Demo label).
// One shared copy for every screen that shows shelves.

import { useEffect, useSyncExternalStore } from "react";
import { ensureBooks } from "@/components/book-loader";
import { useT } from "@/components/i18n";
import { loadMyState, meApi, newId, onMyState } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { refreshReaders } from "@/components/social/readers-store";
import { useToast } from "@/components/toast";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";
import type { CustomShelf } from "@/lib/reader-data";

export type { CustomShelf };

// Kantha thread colours; white text and covers read well on all of them.
export const shelfColors = ["#2e3192", "#b4235a", "#0f766e", "#9a6500", "#5e2a84", "#c4672f", "#12143a"];

const KEY = "boio-shelves-v1";
const seed: CustomShelf[] = [
  { id: "s1", name: "বর্ষার বই", description: "Rainy afternoon reads.", isPublic: true, color: "#2c5866", coverBookId: W["padma-nadir-majhi"], bookIds: [W["padma-nadir-majhi"], W["pather-panchali"], W["hajar-bochor"]] },
  { id: "s2", name: "Detectives I love", isPublic: true, color: "#3b2a4a", bookIds: [W.feluda, W["misir-ali"]] },
  { id: "s3", name: "Gift ideas", isPublic: false, color: "#b08d3c", bookIds: [W.gitanjali, W.alchemist] },
];

type Mode = "guest" | "server";
const NONE: CustomShelf[] = [];
let shelves: CustomShelf[] = NONE;
let ready = false;
let mode: Mode | null = null;
let unsub: (() => void) | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

function start(next: Mode) {
  if (mode === next) return;
  mode = next;
  unsub?.();
  unsub = null;
  ready = false;
  if (next === "server") {
    void loadMyState();
    unsub = onMyState((s) => {
      shelves = s.shelves;
      ready = true;
      emit();
      void ensureBooks(s.shelves.flatMap((x) => x.bookIds)).then((added) => {
        if (added) {
          shelves = [...shelves];
          emit();
        }
      });
    });
    return;
  }
  shelves = seed;
  try {
    migrateBookIds();
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(parsed)) shelves = parsed as CustomShelf[];
  } catch {}
  ready = true;
  emit();
}

export function useShelves() {
  const me = useMe();
  const t = useT();
  const toast = useToast();
  const list = useSyncExternalStore(
    subscribe,
    () => shelves,
    () => NONE,
  );
  useEffect(() => {
    if (me !== undefined) start(me ? "server" : "guest");
  }, [me]);

  /** Update every screen now; signed in, store it (a refusal reloads the server's shelves). */
  const save = (next: CustomShelf[], send?: () => Promise<{ ok: boolean; error?: string }>) => {
    shelves = next;
    emit();
    if (mode !== "server") {
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return;
    }
    void send?.().then((r) => {
      if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
      else refreshReaders();
    });
  };
  const put = (s: CustomShelf) => () => meApi("PUT", `/api/me/shelves/${encodeURIComponent(s.id)}`, s);

  const create = (s: Omit<CustomShelf, "id">) => {
    // Stable, unique id: used in /shelves/<id> and shared /shelf/<id> links.
    const id = mode === "server" ? newId() : `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const shelf = { ...s, id };
    save([...shelves, shelf], put(shelf));
    return id;
  };
  const update = (id: string, patch: Partial<Omit<CustomShelf, "id">>) => {
    const cur = shelves.find((s) => s.id === id);
    if (!cur) return;
    const shelf = { ...cur, ...patch, id };
    save(
      shelves.map((s) => (s.id === id ? shelf : s)),
      put(shelf),
    );
  };
  const remove = (id: string) => save(shelves.filter((s) => s.id !== id), () => meApi("DELETE", `/api/me/shelves/${encodeURIComponent(id)}`));
  const get = (id: string) => list.find((s) => s.id === id);

  return { shelves: list, ready: ready && me !== undefined, create, update, remove, get };
}
