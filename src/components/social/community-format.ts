"use client";

// Bilingual formatting for community screens: member counts, relative times,
// dates. Mock data stores times as short codes ("2h", "1d", "now") or ISO dates.

import { useCallback } from "react";
import { useNow } from "@/components/clock";
import { useLang, useNum } from "@/components/i18n";
import { fmtDateTime, fmtDay, shortAgo } from "@/lib/dates";

/** 18200 → "18.2k" / "১৮.২ হাজার". */
export function useCount() {
  const { lang } = useLang();
  const num = useNum();
  return useCallback(
    (n: number) => {
      if (n < 1000) return num(n);
      const k = (n / 1000).toFixed(1).replace(/\.0$/, "");
      return lang === "bn" ? `${num(k)} হাজার` : `${k}k`;
    },
    [lang, num]
  );
}

const units: Record<string, [string, string]> = { m: ["m", "মিনিট"], h: ["h", "ঘণ্টা"], d: ["d", "দিন"], w: ["w", "সপ্তাহ"], mo: ["mo", "মাস"], y: ["y", "বছর"] };

/**
 * How long ago, everywhere on screen: now, 5m, 2h, 3d, 2w, 4mo, 2y ("২ ঘণ্টা"). Takes a time in ms, or the
 * same short code from shortAgo().
 */
export function useAgo() {
  const { lang } = useLang();
  const num = useNum();
  // Timestamps need the clock: show the date until mounted, so server and browser agree.
  const now = useNow(60_000);
  return useCallback(
    (ago: string | number = "") => {
      if (typeof ago === "number" && now === null) return fmtDay(ago, lang);
      const code = typeof ago === "number" ? shortAgo(ago, now ?? ago) : ago;
      if (code === "now") return lang === "bn" ? "এইমাত্র" : "now";
      const m = /^(\d+)(mo|[mhdwy])$/.exec(code);
      if (!m) return code;
      const [en, bn] = units[m[2]];
      return lang === "bn" ? `${num(m[1])} ${bn}` : `${m[1]}${en}`;
    },
    [lang, num, now]
  );
}

/** ISO date/time → "1 Dec" / "১ ডিসে"; with time → "Sat 7 Dec, 8:00 pm". */
export function useDate() {
  const { lang } = useLang();
  return useCallback(
    (iso: string, withTime = false) => (withTime ? fmtDateTime(iso, lang) : fmtDay(iso, lang)),
    [lang]
  );
}
