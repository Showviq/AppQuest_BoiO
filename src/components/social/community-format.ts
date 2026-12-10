"use client";

// Bilingual formatting for community screens: member counts, relative times,
// dates. Mock data stores times as short codes ("2h", "1d", "now") or ISO dates.

import { useCallback } from "react";
import { useNow } from "@/components/clock";
import { useLang, useNum } from "@/components/i18n";
import { fmtDateTime, fmtDay } from "@/lib/dates";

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

const units = {
  m: ["m", "মিনিট"],
  h: ["h", "ঘণ্টা"],
  d: ["d", "দিন"],
  w: ["w", "সপ্তাহ"],
} as const;

/** "2h" → "2h" / "২ ঘণ্টা"; also accepts a timestamp in ms. */
export function useAgo() {
  const { lang } = useLang();
  const num = useNum();
  // Timestamps need the clock: show the date until mounted, so server and browser agree.
  const now = useNow(60_000);
  return useCallback(
    (ago: string | number) => {
      if (typeof ago === "number" && now === null) return fmtDay(ago, lang);
      let code = typeof ago === "number" ? fromMs(ago, now ?? ago) : ago;
      if (code === "now") return lang === "bn" ? "এইমাত্র" : "now";
      const m = /^(\d+)([mhdw])$/.exec(code);
      if (!m) return code;
      code = m[2];
      const [en, bn] = units[code as keyof typeof units];
      return lang === "bn" ? `${num(m[1])} ${bn}` : `${m[1]}${en}`;
    },
    [lang, num, now]
  );
}

function fromMs(at: number, now: number) {
  const s = Math.max(0, (now - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / (7 * 86400))}w`;
}

/** ISO date/time → "1 Dec" / "১ ডিসে"; with time → "Sat 7 Dec, 8:00 pm". */
export function useDate() {
  const { lang } = useLang();
  return useCallback(
    (iso: string, withTime = false) => (withTime ? fmtDateTime(iso, lang) : fmtDay(iso, lang)),
    [lang]
  );
}
