"use client";

// Dual-language UI (D-018). Strings live next to where they are used, as pairs:
//   const t = useT();  t("Home", "হোম")
// No central dictionary, so features can add strings without touching this file.
// Book titles and user content are never translated; only interface labels.

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import * as D from "@/lib/dates";

export type Lang = "en" | "bn";
export const LANG_KEY = "boio-lang";

type Ctx = { lang: Lang; setLang: (l: Lang) => void };
const LangCtx = createContext<Ctx>({ lang: "en", setLang: () => {} });

export function LangProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("en");

  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved === "bn" || saved === "en") setLangState(saved);
    } catch {}
  }, []);

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    document.documentElement.lang = l;
    try {
      localStorage.setItem(LANG_KEY, l);
    } catch {}
  }, []);

  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);

/** Returns a picker: t(english, bangla). */
export function useT() {
  const { lang } = useLang();
  return useCallback((en: string, bn: string) => (lang === "bn" ? bn : en), [lang]);
}

/** Bangla digits for counts when the UI is in Bangla. */
export function useNum() {
  const { lang } = useLang();
  return useCallback(
    (n: number | string) => (lang === "bn" ? String(n).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]) : String(n)),
    [lang]
  );
}

/**
 * Dates and numbers in the UI language, identical on server and browser (src/lib/dates.ts).
 *   const f = useFmt();  f.date(iso) → "8 Dec 2026" / "৮ ডিসে ২০২৬"
 */
export function useFmt() {
  const { lang } = useLang();
  return useMemo(
    () => ({
      lang,
      num: (n: number) => D.groupNum(n, lang),
      lakh: (n: number) => D.groupNum(n, lang, "indian"),
      day: (d: D.DateInput) => D.fmtDay(d, lang),
      date: (d: D.DateInput) => D.fmtDate(d, lang),
      weekdayDay: (d: D.DateInput) => D.fmtWeekdayDay(d, lang),
      monthYear: (d: D.DateInput) => D.fmtMonthYear(d, lang),
      month: (d: D.DateInput, width?: "short" | "long") => D.monthName(d, lang, width),
      weekday: (d: D.DateInput, width?: "short" | "long" | "narrow") => D.weekdayName(d, lang, width),
      time: (d: D.DateInput) => D.fmtTime(d, lang),
      dateTime: (d: D.DateInput) => D.fmtDateTime(d, lang),
      ago: (d: D.DateInput, now: number) => D.fmtAgo(d, now, lang),
    }),
    [lang],
  );
}

/** EN | বাং switch. Radio-group semantics; works in nav bars and settings. */
export function LangToggle({ className = "" }: { className?: string }) {
  const { lang, setLang } = useLang();
  const opt = (l: Lang, label: string, aria: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={lang === l}
      aria-label={aria}
      onClick={() => setLang(l)}
      className={`h-8 min-w-11 rounded-full px-3 text-xs font-semibold transition-colors ${
        lang === l ? "bg-forest text-on-forest" : "text-ink-soft hover:text-ink"
      }`}
    >
      {label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="Language / ভাষা" className={`inline-flex rounded-full border border-line bg-surface p-0.5 ${className}`}>
      {opt("en", "EN", "English")}
      {opt("bn", "বাং", "বাংলা")}
    </div>
  );
}
