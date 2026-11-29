"use client";

import { useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { useTerm } from "@/lib/i18n-terms";
import { Accordion, BackButton, Card, Chip, PageTitle, Stat } from "@/components/ui";
import { books, getBook } from "@/lib/mock-data";

// Demo history: books finished per month over the last 12 months (oldest first).
const MONTHLY_DEMO = [1, 2, 1, 3, 2, 0, 1, 2, 4, 2, 1, 2];
const GENRE_DEMO: Record<string, number> = { Fiction: 7, Classic: 6, Mystery: 4, Poetry: 2, Memoir: 1, Adventure: 2 };
const LANG_DEMO = { bn: 14, en: 5 };

type Range = "12m" | "6m";

export default function Stats() {
  const { library } = useLibrary();
  const [range, setRange] = useState<Range>("12m");
  const [hover, setHover] = useState<number | null>(null);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const ui = useLang().lang;
  const loc = ui === "bn" ? "bn-BD" : "en-GB";

  const readIds = Object.entries(library).filter(([, e]) => e.shelf === "read").map(([id]) => id);
  const readBooks = readIds.map(getBook).filter((b) => b !== undefined);

  // Months (labels) ending with the current one; current month gets this library's finished books.
  const now = new Date();
  const monthly = MONTHLY_DEMO.map((v, i) => ({
    label: new Date(now.getFullYear(), now.getMonth() - 11 + i, 1).toLocaleDateString(loc, { month: "short" }),
    value: v + (i === 11 ? readBooks.length : 0),
  })).slice(range === "6m" ? 6 : 0);
  const max = Math.max(...monthly.map((m) => m.value), 1);

  const genres = { ...GENRE_DEMO };
  for (const b of readBooks) for (const g of b.genres) genres[g] = (genres[g] ?? 0) + 1;
  const genreRows = Object.entries(genres).sort((a, b) => b[1] - a[1]);
  const genreMax = genreRows[0]?.[1] ?? 1;

  const lang = { ...LANG_DEMO };
  for (const b of readBooks) lang[b.lang]++;
  const langTotal = lang.bn + lang.en;
  const bnPct = Math.round((lang.bn / langTotal) * 100);

  const totalBooks = monthly.reduce((sum, m) => sum + m.value, 0);
  const pages = Object.values(library).reduce((sum, e) => sum + e.page, 0) + 4120;
  const minutes = Object.values(library).reduce((sum, e) => sum + (e.sessions ?? []).reduce((m, s) => m + s.minutes, 0), 0) + 5400;
  const avgPages = Math.round(books.reduce((sum, b) => sum + b.pages, 0) / books.length);

  const H = 140;

  return (
    <>
      <BackButton href="/library" />
      <PageTitle>{t("Stats", "পরিসংখ্যান")}</PageTitle>

      <Card className="grid grid-cols-2 gap-y-4 py-4 min-[400px]:grid-cols-4">
        <Stat value={totalBooks} label={t("Books", "বই")} />
        <Stat value={t(`${(pages / 1000).toFixed(1)}k`, `${n((pages / 1000).toFixed(1))} হাজার`)} label={t("Pages", "পৃষ্ঠা")} />
        <Stat value={n(Math.round(minutes / 60))} label={t("Hours", "ঘণ্টা")} />
        <Stat value={avgPages} label={t("Avg pages", "গড় পৃষ্ঠা")} />
      </Card>

      <Card className="mt-4 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{t("Books per month", "মাসে কত বই")}</h2>
          <div className="flex gap-1" role="group" aria-label={t("Range", "সময়সীমা")}>
            {(["6m", "12m"] as Range[]).map((r) => (
              <Chip key={r} active={range === r} onClick={() => setRange(r)}>
                {r === "6m" ? t("6m", "৬ মাস") : t("12m", "১২ মাস")}
              </Chip>
            ))}
          </div>
        </div>
        <div className="relative" style={{ height: H + 24 }} onMouseLeave={() => setHover(null)}>
          {/* recessive gridlines */}
          {[0.5, 1].map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-dashed border-line" style={{ top: H - H * f }}>
              <span className="absolute -top-2.5 right-0 bg-surface pl-1 text-2xs text-ink-soft">{n(Math.round(max * f))}</span>
            </div>
          ))}
          <ul className="absolute inset-x-0 top-0 flex items-end gap-[2px] pr-6" style={{ height: H }}>
            {monthly.map((m, i) => (
              <li
                key={i}
                className="relative flex h-full flex-1 items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
              >
                <span
                  className={`w-full max-w-7 rounded-t-[4px] transition-colors ${hover === null || hover === i ? "bg-forest" : "bg-forest/40"}`}
                  style={{ height: Math.max(2, (m.value / max) * H) }}
                  role="img"
                  aria-label={`${m.label}: ${n(m.value)}`}
                />
                {hover === i && (
                  <span aria-hidden className="absolute -top-8 z-10 whitespace-nowrap rounded-lg bg-ink px-2 py-1 text-xs text-bg shadow-md">
                    {m.label} · {n(m.value)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <ul aria-hidden className="absolute inset-x-0 bottom-0 flex gap-[2px] pr-6 text-center text-2xs text-ink-soft">
            {monthly.map((m, i) => (
              <li key={i} className="flex-1">
                {range === "12m" && i % 2 ? "" : m.label}
              </li>
            ))}
          </ul>
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="mb-3 font-semibold">{t("Bangla vs English", "বাংলা বনাম ইংরেজি")}</h2>
        <div className="flex h-4 gap-[2px] overflow-hidden rounded-full" aria-hidden>
          <div className="bg-forest" style={{ width: `${bnPct}%` }} />
          <div className="bg-gold" style={{ width: `${100 - bnPct}%` }} />
        </div>
        <div className="mt-3 flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm tabular-nums">
          <span className="flex items-center gap-2">
            <span className="size-3 rounded-sm bg-forest" aria-hidden /> {t("Bangla", "বাংলা")} <b>{n(bnPct)}%</b>
            <span className="text-ink-soft">({n(lang.bn)})</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="size-3 rounded-sm bg-gold" aria-hidden /> {t("English", "ইংরেজি")} <b>{n(100 - bnPct)}%</b>
            <span className="text-ink-soft">({n(lang.en)})</span>
          </span>
        </div>
      </Card>

      <Card className="mt-4 p-4">
        <h2 className="mb-3 font-semibold">{t("Genres", "ধরন")}</h2>
        <ul className="flex flex-col gap-2.5">
          {genreRows.map(([g, c]) => (
            <li key={g} className="grid grid-cols-[6rem_1fr_2rem] items-center gap-3 text-sm">
              <span className="truncate">{term(g)}</span>
              <span className="h-2.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                <span className="block h-full rounded-full bg-forest" style={{ width: `${(c / genreMax) * 100}%` }} />
              </span>
              <span className="text-right tabular-nums text-ink-soft">{n(c)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card className="mt-4 px-4">
        <Accordion title={t("Table", "সারণি")}>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left">
                <th scope="col" className="py-1 font-medium">
                  {t("Month", "মাস")}
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  {t("Books", "বই")}
                </th>
              </tr>
            </thead>
            <tbody>
              {monthly.map((m, i) => (
                <tr key={i} className="border-t border-line">
                  <td className="py-1">{m.label}</td>
                  <td className="py-1 text-right tabular-nums text-ink">{n(m.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Accordion>
      </Card>
    </>
  );
}
