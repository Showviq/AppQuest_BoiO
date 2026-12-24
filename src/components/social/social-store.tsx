"use client";

// My social state (D-018), signed in only: PostgreSQL through /api/me/* (follows, requests, privacy).
// - Follow graph, Instagram model: public account → follow at once;
//   private account → "requested" until they accept (the server decides from their setting).
// - My privacy (public/private) and incoming follow requests.
// My readings and reviews are in the library store.

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useT } from "@/components/i18n";
import { loadMyState, meApi, onMyState, reloadMyState } from "@/components/me-data";
import { type SaveKind, guestMay } from "@/components/guest-gate";
import { useMe } from "@/components/me-store";
import { refreshReaders } from "@/components/social/readers-store";
import { useToast } from "@/components/toast";
import type { FollowState, MyState } from "@/lib/reader-data";

export type { FollowState };

type State = {
  follows: Record<string, FollowState>; // handle → my state toward them
  requests: { handle: string; at: number }[]; // incoming, pending
  followers: string[]; // accepted followers of me
  isPrivate: boolean;
  /** Whole days since I joined (0 signed out). */
  accountDays: number;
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
};

const SocialCtx = createContext<Ctx | null>(null);

const fromServer = (s: MyState): State => ({ follows: s.follows, requests: s.requests, followers: s.followers, isPrivate: s.isPrivate, accountDays: s.accountDays });
const EMPTY: State = { follows: {}, requests: [], followers: [], isPrivate: false, accountDays: 0 };

export function SocialProvider({ children }: { children: React.ReactNode }) {
  const me = useMe();
  const t = useT();
  const toast = useToast();
  const [state, setState] = useState<State>(EMPTY);
  const [ready, setReady] = useState(false);
  const latest = useRef(EMPTY);
  const signedIn = useRef(false);

  useEffect(() => {
    if (me === undefined) return;
    signedIn.current = !!me;
    if (me) {
      void loadMyState();
      return onMyState((s) => {
        latest.current = fromServer(s);
        setState(latest.current);
        setReady(true);
      });
    }
    latest.current = EMPTY;
    setState(latest.current);
    setReady(true);
  }, [me]);

  /** Update the screen now; signed in, `send` stores it and the readers' view is refreshed. */
  const save = useCallback(
    (fn: (s: State) => State, send?: () => Promise<{ ok: boolean; error?: string }>, kind: SaveKind = "social") => {
      if (!guestMay(kind, () => save(fn, send, kind))) return;
      const next = fn(latest.current);
      latest.current = next;
      setState(next);
      if (!signedIn.current) return;
      void send?.().then((r) => {
        if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
        else refreshReaders();
      });
    },
    [toast, t],
  );

  const followApi = (action: string, handle: string) => () => meApi("POST", "/api/me/follows", { action, handle });

  const value: Ctx = {
    ...state,
    ready,
    stateOf: (h) => state.follows[h] ?? "none",
    follow: (h, isPrivate) =>
      save(
        (s) => ({ ...s, follows: { ...s.follows, [h]: isPrivate ? "requested" : "following" } }),
        async () => {
          const r = await followApi("follow", h)();
          // The server decides "following" or "requested" from their current setting.
          const st = r.data?.state;
          if (r.ok && (st === "following" || st === "requested")) {
            latest.current = { ...latest.current, follows: { ...latest.current.follows, [h]: st } };
            setState(latest.current);
          }
          return r;
        },
      ),
    unfollow: (h) =>
      save((s) => {
        const follows = { ...s.follows };
        delete follows[h];
        return { ...s, follows };
      }, followApi("unfollow", h)),
    accept: (h) =>
      save((s) => ({ ...s, requests: s.requests.filter((r) => r.handle !== h), followers: [...new Set([...s.followers, h])] }), followApi("accept", h)),
    decline: (h) => save((s) => ({ ...s, requests: s.requests.filter((r) => r.handle !== h) }), followApi("decline", h)),
    // Going public accepts waiting requests on the server: reload to show them as followers.
    setPrivate: (v) =>
      save(
        (s) => ({ ...s, isPrivate: v }),
        () => meApi("PATCH", "/api/auth/profile", { isPrivate: v }).then((r) => (r.ok && !v && void reloadMyState(), r)),
      ),
  };

  return <SocialCtx.Provider value={value}>{children}</SocialCtx.Provider>;
}

export function useSocial() {
  const ctx = useContext(SocialCtx);
  if (!ctx) throw new Error("useSocial outside SocialProvider");
  return ctx;
}
