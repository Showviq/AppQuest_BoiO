"use client";

import { CalendarCheck, Flame, NotebookPen, Plus, Timer } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { MyCover } from "@/components/library/my-cover";
import { allSessions, readingStreak, useLibrary } from "@/components/library-store";
import { DiaryForm } from "@/components/log/diary-form";
import { Sheet } from "@/components/sheet";
import { Accordion, BackButton, Button, Card, EmptyState, PageTitle, Stat, Tabs } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { useFmt, useLang, useNum, useT } from "@/components/i18n";
import { dayNumber } from "@/lib/dates";
import { LibraryNav } from "@/components/library/library-nav";
import { bookHref } from "@/lib/links";

const DAY = 86_400_000;

export default function Diary() {
  const { library } = useLibrary();
  const t = useT();
  const n = useNum();
  const { lang } = useLang();
  const fmt = useFmt();
  const dayLabel = (ts: number) => {
    const d = dayNumber() - dayNumber(ts);
    if (d === 0) return t("Today", "আজ");
    if (d === 1) return t("Yesterday", "গতকাল");
    return fmt.day(ts);
  };
  const [tab, setTab] = useState<"log" | "notes">("log");
  const [sheet, setSheet] = useState<"session" | "note" | null>(null);

  const sessions = allSessions(library);
  const streak = readingStreak(library);
  const weekStart = Date.now() - 7 * DAY;
  const week = sessions.filter((s) => s.date >= weekStart);
  const notes = Object.entries(library)
    .flatMap(([id, e]) => (e.notes ?? []).map((n) => ({ bookId: id, ...n })))
    .sort((a, b) => b.date - a.date);

  // last 7 days dots
  const today = dayNumber();
  const days = new Set(sessions.map((s) => dayNumber(s.date)));
  const dots = Array.from({ length: 7 }, (_, i) => today - 6 + i);

  return (
    <>
      <BackButton href="/library" />
      <PageTitle
        action={
          <Button size="sm" className="min-h-10" onClick={() => setSheet(tab === "notes" ? "note" : "session")}>
            <Plus size={16} aria-hidden /> {tab === "notes" ? t("Note", "নোট") : t("Log", "লগ")}
          </Button>
        }
      >
        {t("Diary", "ডায়েরি")}
      </PageTitle>
      <LibraryNav />

      <div className="rounded-2xl bg-forest p-4 text-on-forest shadow-sm">
        <div className="flex items-center gap-3">
          <Flame size={32} className="text-gold" aria-hidden />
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
                className={`grid size-7 place-items-center rounded-full ${days.has(d) ? "bg-gold text-forest" : "border border-on-forest/30"}`}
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
        <Stat value={week.length} label={t("Sessions · 7d", "সেশন · ৭ দিন")} />
        <Stat value={week.reduce((sum, s) => sum + s.pages, 0)} label={t("Pages · 7d", "পৃষ্ঠা · ৭ দিন")} />
        <Stat value={`${n(Math.round(week.reduce((sum, s) => sum + s.minutes, 0) / 60 * 10) / 10)}${t("h", " ঘণ্টা")}`} label={t("Time · 7d", "সময় · ৭ দিন")} />
      </Card>

      <Tabs
        label={t("Diary", "ডায়েরি")}
        value={tab}
        onChange={setTab}
        tabs={[
          { id: "log", label: t("Sessions", "সেশন") },
          { id: "notes", label: `${t("Notes", "নোট")} ${n(notes.length)}` },
        ]}
      />

      {tab === "log" ? (
        sessions.length === 0 ? (
          <EmptyState
            compact
            icon={CalendarCheck}
            title={t("No sessions yet", "এখনো কোনো সেশন নেই")}
            action={
              <Button size="sm" onClick={() => setSheet("session")}>
                <Plus size={16} aria-hidden /> {t("Log", "লগ")}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {sessions.map((s, i) => {
              const b = getBook(s.bookId);
              if (!b) return null;
              return (
                <li key={i} className="flex items-center gap-3 py-3">
                  <MyCover book={b} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-serif">{b.title}</p>
                    <p className="flex items-center gap-1 text-sm tabular-nums text-ink-soft">
                      {n(s.pages)} {t("pages", "পৃষ্ঠা")} · <Timer size={13} aria-hidden /> {n(s.minutes)}{t("m", " মিনিট")}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs text-ink-soft">{dayLabel(s.date)}</span>
                </li>
              );
            })}
          </ul>
        )
      ) : notes.length === 0 ? (
        <EmptyState
          compact
          icon={NotebookPen}
          title={t("No notes yet", "এখনো কোনো নোট নেই")}
          action={
            <Button size="sm" onClick={() => setSheet("note")}>
              <Plus size={16} aria-hidden /> {t("Note", "নোট")}
            </Button>
          }
        />
      ) : (
        <Card className="px-4">
          {Object.entries(library)
            .filter(([, e]) => e.notes?.length)
            .map(([id, e]) => {
              const b = getBook(id);
              if (!b) return null;
              return (
                <Accordion key={id} title={b.title} meta={n(e.notes!.length)} defaultOpen>
                  <ul className="flex flex-col gap-3">
                    {[...e.notes!].reverse().map((nt, i) => (
                      <li key={i} className="border-l-2 border-gold pl-3">
                        <p className="font-serif text-ink">{nt.text}</p>
                        <p className="text-xs">
                          {nt.page ? `${t("p.", "পৃ.")} ${n(nt.page)} · ` : ""}
                          {dayLabel(nt.date)}
                        </p>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href={bookHref(id)}
                    className="mt-2 inline-flex min-h-9 items-center text-sm font-medium text-forest underline-offset-4 hover:underline"
                  >
                    {t("See book", "বইটি দেখুন")}
                  </Link>
                </Accordion>
              );
            })}
        </Card>
      )}

      <Sheet open={sheet !== null} onClose={() => setSheet(null)} title={sheet === "note" ? t("New note", "নতুন নোট") : t("Log session", "সেশন লগ করুন")}>
        {sheet && <DiaryForm key={sheet} kind={sheet} onDone={() => setSheet(null)} />}
      </Sheet>
    </>
  );
}
