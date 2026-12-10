"use client";

// Marketplace mock store (localStorage). Reader-to-reader, no in-app payment:
// buyer sends a buy request (asking price) or an offer; seller accepts, declines or
// counters; one accepted deal reserves the listing; on accept both see the other's
// phone (D-015: phone only, no chat); after handover both mark it done and rate.

import { useCallback, useSyncExternalStore } from "react";
import { useNum, useT } from "@/components/i18n";
import { type Listing, getListing, sellers } from "@/lib/mock/market";
import { W } from "@/lib/mock/catalog-map";
import { migrateBookIds } from "@/lib/migrate-book-ids";
import { groupNum } from "@/lib/dates";
import { useNow } from "@/components/clock";

export const ME = "me";

export type ListingStatus = "active" | "reserved" | "sold";
export type MyListing = Listing & { status: ListingStatus; photos?: number; at: number };

export type Method = "pickup" | "delivery";
export type ReqStatus = "waiting" | "accepted" | "countered" | "declined" | "completed";
export type Req = {
  id: string;
  listingId: string;
  /** "out": I am the buyer. "in": a buyer on one of my listings. */
  dir: "in" | "out";
  kind: "buy" | "offer";
  price: number;
  counter?: number;
  method: Method;
  message?: string;
  /** Seller's note on accept (meet-up spot, time). */
  reply?: string;
  /** The other party: buyer name (in) or seller handle (out). */
  party: string;
  status: ReqStatus;
  /** Stars I gave the other party after completion. */
  rated?: number;
  at: number;
};

type State = { v: 2; listings: MyListing[]; requests: Req[]; ratings: Record<string, { sum: number; n: number }> };

const KEY = "boio-market-v2";
const OLD_KEY = "boio-market-mine-v1";
const H = 3600_000;

function seed(): State {
  const now = Date.now();
  let old: MyListing[] = [];
  try {
    migrateBookIds();
    const raw = localStorage.getItem(OLD_KEY);
    if (raw) old = (JSON.parse(raw) as Listing[]).map((l) => ({ ...l, status: "active" as const, at: now }));
  } catch {}
  return {
    v: 2,
    ratings: {},
    listings: [
      ...old,
      { id: "my1", bookId: W["misir-ali"], seller: ME, condition: "Good", price: 200, area: "Mirpur", pickup: true, delivery: true, note: "Name written inside the cover.", ago: "1d", status: "active", at: now - 26 * H },
      { id: "my2", bookId: W["padma-nadir-majhi"], seller: ME, condition: "Like New", price: 240, area: "Mirpur", pickup: true, delivery: false, ago: "6d", status: "sold", at: now - 150 * H },
    ],
    requests: [
      { id: "r1", listingId: "my1", dir: "in", kind: "offer", price: 170, method: "pickup", message: "Can pick up today evening.", party: "Sadia", status: "waiting", at: now - 3 * H },
      { id: "r2", listingId: "my1", dir: "in", kind: "buy", price: 200, method: "delivery", party: "Imran", status: "waiting", at: now - 1 * H },
      { id: "r3", listingId: "my2", dir: "in", kind: "buy", price: 240, method: "pickup", party: "Farhan", status: "completed", rated: 5, at: now - 120 * H },
      { id: "o1", listingId: "l1", dir: "out", kind: "buy", price: 280, method: "pickup", party: "nusrat.reads", status: "accepted", reply: "Dhanmondi 27, near Rabindra Sarobar, after 5pm.", at: now - 5 * H },
      { id: "o2", listingId: "l3", dir: "out", kind: "offer", price: 380, counter: 420, method: "delivery", party: "ayesha_k", status: "countered", at: now - 20 * H },
      { id: "o3", listingId: "l2", dir: "out", kind: "offer", price: 120, method: "pickup", party: "tanvir", status: "waiting", at: now - 2 * H },
      { id: "o4", listingId: "l6", dir: "out", kind: "offer", price: 200, method: "delivery", party: "tanvir", status: "declined", at: now - 70 * H },
      { id: "o5", listingId: "l7", dir: "out", kind: "buy", price: 120, method: "pickup", party: "ayesha_k", status: "completed", rated: 5, at: now - 200 * H },
    ],
  };
}

/* ── Tiny external store ─────────────────────────────────────────────── */

const EMPTY: State = { v: 2, listings: [], requests: [], ratings: {} };
let state: State | null = null;
const subs = new Set<() => void>();

function load(): State {
  if (state) return state;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as State) : null;
    state = parsed?.v === 2 ? parsed : seed();
  } catch {
    state = seed();
  }
  persist();
  return state;
}
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
}
function update(fn: (s: State) => State) {
  state = fn(load());
  persist();
  subs.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

const patchReq = (id: string, p: Partial<Req>) => (s: State): State => ({
  ...s,
  requests: s.requests.map((r) => (r.id === id ? { ...r, ...p } : r)),
});
const setListing = (id: string, status: ListingStatus) => (s: State): State => ({
  ...s,
  listings: s.listings.map((l) => (l.id === id ? { ...l, status } : l)),
});

/** Demo: the other side answers a few seconds later. */
const REPLY_MS = 4000;

export const market = {
  addListing(l: MyListing) {
    update((s) => ({ ...s, listings: [l, ...s.listings] }));
  },
  removeListing(id: string) {
    update((s) => ({ ...s, listings: s.listings.filter((l) => l.id !== id), requests: s.requests.filter((r) => r.listingId !== id) }));
  },

  /* Buyer side */
  send(r: Omit<Req, "id" | "at" | "status" | "dir">) {
    const id = `o${Date.now()}`;
    update((s) => ({ ...s, requests: [{ ...r, id, dir: "out", status: "waiting", at: Date.now() }, ...s.requests] }));
    const asking = getListing(r.listingId)?.price ?? r.price;
    setTimeout(() => {
      const cur = load().requests.find((x) => x.id === id);
      if (cur?.status !== "waiting") return;
      if (r.kind === "buy" || r.price >= asking * 0.9) {
        update(patchReq(id, { status: "accepted", reply: r.method === "pickup" ? "Free after 6pm. Text me when you're near." : "Can send by tomorrow. Pay the rider." }));
      } else {
        update(patchReq(id, { status: "countered", counter: Math.round((r.price + asking) / 20) * 10 }));
      }
    }, REPLY_MS);
  },
  acceptCounter(id: string) {
    update((s) => {
      const r = s.requests.find((x) => x.id === id);
      return patchReq(id, { status: "accepted", price: r?.counter ?? r?.price ?? 0 })(s);
    });
  },
  cancel(id: string) {
    update((s) => ({ ...s, requests: s.requests.filter((r) => r.id !== id) }));
  },
  declineCounter(id: string) {
    update(patchReq(id, { status: "declined" }));
  },

  /* Seller side */
  accept(id: string, reply?: string) {
    update((s) => {
      const r = s.requests.find((x) => x.id === id);
      if (!r) return s;
      return setListing(r.listingId, "reserved")(patchReq(id, { status: "accepted", reply: reply?.trim() || undefined })(s));
    });
  },
  decline(id: string) {
    update(patchReq(id, { status: "declined" }));
  },
  counter(id: string, price: number) {
    update(patchReq(id, { status: "countered", counter: price }));
    setTimeout(() => {
      const s = load();
      const r = s.requests.find((x) => x.id === id);
      const taken = s.requests.some((x) => x.listingId === r?.listingId && x.status === "accepted");
      if (r?.status === "countered" && !taken) {
        update((st) => setListing(r.listingId, "reserved")(patchReq(id, { status: "accepted", price })(st)));
      }
    }, REPLY_MS);
  },
  /** Seller backs out of an accepted deal: listing goes live again. */
  release(id: string) {
    update((s) => {
      const r = s.requests.find((x) => x.id === id);
      if (!r) return s;
      return setListing(r.listingId, "active")(patchReq(id, { status: "declined" })(s));
    });
  },

  /* Both sides */
  complete(id: string) {
    update((s) => {
      const r = s.requests.find((x) => x.id === id);
      if (!r) return s;
      const next = patchReq(id, { status: "completed" })(s);
      return r.dir === "in" ? setListing(r.listingId, "sold")(next) : next;
    });
  },
  rate(id: string, stars: number) {
    update((s) => {
      const r = s.requests.find((x) => x.id === id);
      if (!r) return s;
      const next = patchReq(id, { rated: stars })(s);
      if (r.dir !== "out") return next;
      const prev = s.ratings[r.party] ?? { sum: 0, n: 0 };
      return { ...next, ratings: { ...s.ratings, [r.party]: { sum: prev.sum + stars, n: prev.n + 1 } } };
    });
  },
};

/** Whole marketplace state. `ready` is false until localStorage has loaded. */
export function useMarket() {
  const s = useSyncExternalStore(subscribe, load, () => EMPTY);
  return { ...s, ready: s !== EMPTY };
}

/** Seller rating including my ratings of them. */
export function sellerStats(handle: string, ratings: State["ratings"]) {
  const base = sellers[handle];
  if (!base) return null;
  const mine = ratings[handle] ?? { sum: 0, n: 0 };
  const deals = base.deals + mine.n;
  return { ...base, deals, rating: Math.round(((base.rating * base.deals + mine.sum) / deals) * 10) / 10 };
}

/** Kept for older imports. */
export function useMyListings() {
  const { listings } = useMarket();
  return { mine: listings, add: market.addListing, remove: market.removeListing };
}

/* ── Formatting ──────────────────────────────────────────────────────── */

export const taka = (n: number) => `৳${groupNum(n, "en", "indian")}`;

/** ৳280 / ৳২৮০ */
export function useTaka() {
  const num = useNum();
  return useCallback((n: number) => `৳${num(groupNum(n, "en", "indian"))}`, [num]);
}

/** "2h" / "২ ঘণ্টা" from a timestamp or a seed string like "2h", "3d", "now". */
export function useAgo() {
  const t = useT();
  const num = useNum();
  const clock = useNow(60_000);
  return useCallback(
    (v: number | string) => {
      let mins: number;
      if (typeof v === "number") {
        if (clock === null) return "";
        mins = Math.max(0, (clock - v) / 60000);
      }
      else {
        const m = /^(\d+)([mhd])$/.exec(v);
        if (!m) return t("now", "এইমাত্র");
        mins = Number(m[1]) * (m[2] === "d" ? 1440 : m[2] === "h" ? 60 : 1);
      }
      if (mins < 1) return t("now", "এইমাত্র");
      if (mins < 60) return `${num(Math.floor(mins))}${t("m", " মিনিট")}`;
      if (mins < 1440) return `${num(Math.floor(mins / 60))}${t("h", " ঘণ্টা")}`;
      return `${num(Math.floor(mins / 1440))}${t("d", " দিন")}`;
    },
    [t, num, clock]
  );
}

/* ── Demo contacts (phone only, D-015) ───────────────────────────────── */

const PHONES: Record<string, string> = {
  "nusrat.reads": "01712345678",
  tanvir: "01819456723",
  ayesha_k: "01911238845",
  "rafi.bd": "01553907412",
  Sadia: "01722610934",
  Imran: "01675229048",
  Farhan: "01836001275",
};
export const phoneOf = (party: string) => PHONES[party] ?? "01700000000";
export const maskPhone = (p: string) => `${p.slice(0, 3)}•• •••${p.slice(-3)}`;
