"use client";

// Bilingual formatting for community screens: member counts, relative times,
// dates. Mock data stores times as short codes ("2h", "1d", "now") or ISO dates.

import { useCallback } from "react";
import { useLang, useNum } from "@/components/i18n";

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
  return useCallback(
    (ago: string | number) => {
      let code = typeof ago === "number" ? fromMs(ago) : ago;
      if (code === "now") return lang === "bn" ? "এইমাত্র" : "now";
      const m = /^(\d+)([mhdw])$/.exec(code);
      if (!m) return code;
      code = m[2];
      const [en, bn] = units[code as keyof typeof units];
      return lang === "bn" ? `${num(m[1])} ${bn}` : `${m[1]}${en}`;
    },
    [lang, num]
  );
}

function fromMs(at: number) {
  const s = Math.max(0, (Date.now() - at) / 1000);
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
    (iso: string, withTime = false) =>
      new Date(iso).toLocaleString(lang === "bn" ? "bn-BD" : "en-GB", {
        timeZone: "Asia/Dhaka", // same on server and client (no hydration drift)
        day: "numeric",
        month: "short",
        ...(withTime ? { weekday: "short", hour: "numeric", minute: "2-digit", hour12: lang !== "bn" } : {}),
      }),
    [lang]
  );
}
