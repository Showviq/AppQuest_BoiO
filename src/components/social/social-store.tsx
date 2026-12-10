"use client";

// Social state for the mockup (D-018), per browser in localStorage.
// - Follow graph, Instagram model: public account → follow at once;
//   private account → "requested" until they accept.
// - My privacy (public/private) and incoming follow requests.
// - My logs and reviews (Letterboxd model: the only things a reader publishes).

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { Log } from "@/lib/mock/logs";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";

export type FollowState = "none" | "requested" | "following";
export type MyLog = Omit<Log, "handle" | "ago"> & { created: number };

type State = {
  follows: Record<string, FollowState>; // handle → my state toward them
  requests: { handle: string; at: number }[]; // incoming, pending
  followers: string[]; // accepted followers of me
  isPrivate: boolean;
  logs: MyLog[];
};

const KEY = "boio-social-v1";
const seed: State = {
  follows: { "nusrat.reads": "following", ayesha_k: "following", "rafi.bd": "following" },
  requests: [
    { handle: "sadia.islam", at: Date.now() - 3_600_000 },
    { handle: "imran.h", at: Date.now() - 86_400_000 },
  ],
  followers: ["nusrat.reads", "tanvir"],
  isPrivate: false,
  logs: [
    { id: "m1", bookId: W.feluda, rating: 4.5, review: "ফেলুদা কখনো পুরনো হয় না।", date: "2026-11-20", created: Date.now() - 9 * 86_400_000 },
    { id: "m2", bookId: W["1984"], rating: 5, date: "2026-10-08", created: Date.now() - 50 * 86_400_000 },
  ],
};

type Ctx = State & {
  ready: boolean;
  stateOf: (handle: string) => FollowState;
  /** Follow someone. Pass isPrivate from their profile; private → "requested". */
  follow: (handle: string, isPrivate?: boolean) => void;
  unfollow: (handle: string) => void; // also cancels a pending request
  accept: (handle: string) => void;
  decline: (handle: string) => void;
  setPrivate: (v: boolean) => void;
  addLog: (l: Omit<MyLog, "id" | "created">) => string;
  removeLog: (id: string) => void;
};

const SocialCtx = createContext<Ctx | null>(null);

export function SocialProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<State>(seed);
  const [ready, setReady] = useState(false);
  const latest = useRef(seed);

  useEffect(() => {
    try {
      migrateBookIds();
      const raw = localStorage.getItem(KEY);
      if (raw) {
        latest.current = { ...seed, ...JSON.parse(raw) };
        setState(latest.current);
      }
    } catch {}
    setReady(true);
  }, []);

  const save = useCallback((fn: (s: State) => State) => {
    const next = fn(latest.current);
    latest.current = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    setState(next);
  }, []);

  const value: Ctx = {
    ...state,
    ready,
    stateOf: (h) => state.follows[h] ?? "none",
    follow: (h, isPrivate) => save((s) => ({ ...s, follows: { ...s.follows, [h]: isPrivate ? "requested" : "following" } })),
    unfollow: (h) =>
      save((s) => {
        const follows = { ...s.follows };
        delete follows[h];
        return { ...s, follows };
      }),
    accept: (h) => save((s) => ({ ...s, requests: s.requests.filter((r) => r.handle !== h), followers: [...new Set([...s.followers, h])] })),
    decline: (h) => save((s) => ({ ...s, requests: s.requests.filter((r) => r.handle !== h) })),
    setPrivate: (v) => save((s) => ({ ...s, isPrivate: v })),
    addLog: (l) => {
      const id = `m${Date.now()}`;
      save((s) => ({ ...s, logs: [{ ...l, id, created: Date.now() }, ...s.logs] }));
      return id;
    },
    removeLog: (id) => save((s) => ({ ...s, logs: s.logs.filter((l) => l.id !== id) })),
  };

  return <SocialCtx.Provider value={value}>{children}</SocialCtx.Provider>;
}

export function useSocial() {
  const ctx = useContext(SocialCtx);
  if (!ctx) throw new Error("useSocial outside SocialProvider");
  return ctx;
}
