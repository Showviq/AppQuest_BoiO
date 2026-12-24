"use client";

// Demo state of the publisher tabs in Studio (stall number, plan requests): this browser only (D-036).

import { useCallback, useEffect, useState } from "react";

export type PlanId = "boost" | "spotlight";
type State = { plans: { plan: PlanId; bookId?: string; at: number }[]; stall?: string };

const KEY = "boio-partner-v1";
const EMPTY: State = { plans: [] };

function read(): State {
  try {
    return { ...EMPTY, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") };
  } catch {
    return EMPTY;
  }
}

export function usePromoDemo() {
  const [state, setState] = useState<State>(EMPTY);
  useEffect(() => setState(read()), []);
  const update = useCallback((change: (s: State) => State) => {
    const next = change(read());
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    setState(next);
  }, []);
  return {
    ...state,
    requestPlan: (plan: PlanId, bookId?: string) => update((s) => ({ ...s, plans: [{ plan, bookId, at: Date.now() }, ...s.plans] })),
    setStall: (stall: string) => update((s) => ({ ...s, stall })),
  };
}

/** Publisher plans: B2B, billed by invoice (too large for carrier billing). */
export const publisherPlans: { id: PlanId; name: [string, string]; price: [string, string]; perks: [string, string][] }[] = [
  {
    id: "boost",
    name: ["Book Boost", "বুক বুস্ট"],
    price: ["৳1,000 / 7 days", "৳১,০০০ / ৭ দিন"],
    perks: [["Featured in Discover", "আবিষ্কার পাতায় ফিচার্ড"], ["Promoted tag", "প্রমোটেড ট্যাগ"]],
  },
  {
    id: "spotlight",
    name: ["Boi Mela Spotlight", "বইমেলা স্পটলাইট"],
    price: ["৳5,000 / fair", "৳৫,০০০ / মেলা"],
    perks: [
      ["Top of Boi Mela trending", "বইমেলা ট্রেন্ডিংয়ের শীর্ষে"],
      ["Stall pinned in Boi Mela", "বইমেলায় স্টল পিন করা"],
      ["Offer SMS to opted-in readers", "সম্মতি দেওয়া পাঠকদের অফার SMS"],
    ],
  },
];
