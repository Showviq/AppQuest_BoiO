"use client";

// My ratings and reviews of audiobooks (an audiobook is its own title, D-027). Kept on this
// device until the backend: there they become library.log rows whose work_id is the
// audiobook id (db/schema/app-v0-draft.sql).

import { useCallback, useEffect, useState } from "react";
import { REVIEW_MAX } from "@/lib/limits";
import { type Audiobook, audioReviews } from "@/lib/mock/audio";

export type MyAudioReview = { rating: number; text?: string; date: string };
type Store = Record<string, MyAudioReview>;
const KEY = "boio-audio-reviews-v1";

export function useAudioReviews() {
  const [mine, setMine] = useState<Store>({});
  useEffect(() => {
    try {
      setMine(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
    } catch {}
  }, []);

  const save = useCallback((audioId: string, r: MyAudioReview | null) => {
    setMine((cur) => {
      const next = { ...cur };
      if (r) next[audioId] = { ...r, text: r.text?.slice(0, REVIEW_MAX) };
      else delete next[audioId];
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  return { mine, save };
}

/** Average and count, with my rating counted in. */
export function audioRating(a: Audiobook, my?: MyAudioReview) {
  const count = a.ratingCount + (my?.rating ? 1 : 0);
  const sum = a.ratingAvg * a.ratingCount + (my?.rating ?? 0);
  return { avg: count ? Math.round((sum / count) * 10) / 10 : 0, count };
}

export const reviewsOf = (audioId: string) => audioReviews.filter((r) => r.audioId === audioId);
