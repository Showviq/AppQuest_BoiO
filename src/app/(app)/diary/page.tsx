"use client";

// My diary (docs/14-reading-model.md): one timeline of what I read, noted and finished. Only I see it.

import { CalendarCheck, Flame, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { openAdd } from "@/components/add-sheet";
import { useFmt, useLang, useNum, useT } from "@/components/i18n";
import { LibraryNav } from "@/components/library/library-nav";
import { allSessions, readingStreak, useLibrary } from "@/components/library-store";
import { DiaryDays } from "@/components/log/diary";
import { BackButton, Button, Card, Chip, EmptyState, PageTitle, Rail, Stat } from "@/components/ui";
import { DAY_MS as DAY, dayNumber } from "@/lib/dates";
import { diaryLines } from "@/lib/reading";

type Show = "all" | "note" | "finished";
const PAGE = 40;

export default function Diary() {
  const { library, logs } = useLibrary();
  const t = useT();
  const n = useNum();
  const { lang } = useLang();
  const fmt = useFmt();
  const [show, setShow] = useState<Show>("all");
  const [shown, setShown] = useState(PAGE);

  const lines = useMemo(() => diaryLines(library, logs), [library, logs]);
  const list = show === "all" ? lines : lines.filter((l) => l.kind === show);
  const sessions = allSessions(library);
  const streak = readingStreak(library);
  const today = dayNumber();
  const week = sessions.filter((s) => dayNumber(s.date) > today - 7);
  const days = new Set(sessions.map((s) => dayNumber(s.date)));
  const dots = Array.from({ length: 7 }, (_, i) => today - 6 + i);
  const minutes = week.reduce((sum, s) => sum + s.minutes, 0);
  const pick = (v: Show) => {
    setShow(v);
    setShown(PAGE);
  };
  const add = (
    <Button size="sm" className="min-h-10" onClick={() => openAdd("update")}>
      <Plus size={16} aria-hidden /> {t("Update", "আপডেট")}
    </Button>
  );

  return (
    <>
      <BackButton href="/library" />
      <PageTitle action={add}>{t("Diary", "ডায়েরি")}</PageTitle>
      <LibraryNav />

      <div className="rounded-2xl bg-forest p-4 text-on-forest shadow-sm">
        <div className="flex items-center gap-3">
          <Flame size={32} aria-hidden />
          <div>
            <p className="text-3xl font-semibold leading-none tabular-nums">{n(streak)}</p>
            <p className="text-sm opacity-90">{t("day streak", "দিনের ধারা")}</p>
          </div>
        </div>
        <ul className="mt-4 flex justify-between" aria-label={t("Last 7 days", "গত ৭ দিন")}>
          {dots.map((d) => (
            <li key={d} className="flex flex-col items-center gap-1 text-2xs opacity-90">
              <span
                aria-hidden
                className={`grid size-7 place-items-center rounded-full ${days.has(d) ? "bg-on-forest text-forest" : "border border-on-forest/30"}`}
              >
                {days.has(d) && <Flame size={14} />}
              </span>
              <span aria-hidden>{fmt.weekday(d * DAY, lang === "bn" ? "short" : "narrow")}</span>
              <span className="sr-only">
                {fmt.weekday(d * DAY, "long")}: {days.has(d) ? t("read", "পড়েছেন") : t("no reading", "পড়া হয়নি")}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <Card className="my-6 grid grid-cols-3 divide-x divide-line py-4">
        <Stat value={new Set(week.map((s) => dayNumber(s.date))).size} label={t("Days · 7d", "দিন · ৭ দিনে")} />
        <Stat value={week.reduce((sum, s) => sum + s.pages, 0)} label={t("Pages · 7d", "পৃষ্ঠা · ৭ দিনে")} />
        <Stat value={minutes ? (minutes < 60 ? `${n(minutes)}${t("m", " মি")}` : `${n(Math.round(minutes / 6) / 10)}${t("h", " ঘণ্টা")}`) : "–"} label={t("Time · 7d", "সময় · ৭ দিনে")} />
      </Card>

      <Rail as="div" className="mb-4 gap-2" role="group" label={t("Show", "দেখান")}>
        <Chip active={show === "all"} onClick={() => pick("all")}>
          {t("All", "সব")}
        </Chip>
        <Chip active={show === "note"} onClick={() => pick("note")}>
          {t("Notes", "নোট")}
        </Chip>
        <Chip active={show === "finished"} onClick={() => pick("finished")}>
          {t("Finished", "শেষ করা")}
        </Chip>
      </Rail>

      {list.length === 0 ? (
        <EmptyState compact icon={CalendarCheck} title={t("Nothing here yet", "এখনো কিছু নেই")} action={show === "all" ? add : undefined} />
      ) : (
        <DiaryDays lines={list.slice(0, shown)} />
      )}
      {list.length > shown && (
        <Button variant="outline" className="mx-auto mt-5 flex" onClick={() => setShown((x) => x + PAGE)}>
          {t("Show more", "আরও দেখুন")}
        </Button>
      )}
    </>
  );
}
