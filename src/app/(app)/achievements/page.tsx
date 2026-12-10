"use client";

import {
  BookOpen, Brain, Check, Feather, Flame, Languages, Lock, MapPin, Moon, PenLine, Trophy, UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { BackButton, Badge as Pill, PageTitle, Progress, SectionHead } from "@/components/ui";
import { type Badge, badges, dailyChallenges, me } from "@/lib/mock/play";

const icons = { BookOpen, Flame, Languages, PenLine, Brain, MapPin, Feather, UsersRound, Moon };

export default function Achievements() {
  const [open, setOpen] = useState<Badge | null>(null);
  const t = useT();
  const n = useNum();
  const levelPct = ((me.xp - me.levelStart) / (me.nextXp - me.levelStart)) * 100;
  const earned = badges.filter((b) => b.earned).length;

  return (
    <>
      <BackButton href="/profile" />
      <PageTitle
        action={
          <Link
            href="/leaderboard"
            aria-label={t("Leaderboard", "লিডারবোর্ড")}
            title={t("Leaderboard", "লিডারবোর্ড")}
            className="grid size-11 place-items-center rounded-full text-ink transition-colors hover:bg-surface-2"
          >
            <Trophy size={22} aria-hidden />
          </Link>
        }
      >
        {t("Achievements", "অর্জন")}
      </PageTitle>

      <div className="rounded-2xl bg-forest p-5 text-on-forest shadow-sm">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-sm font-medium">{t("Level", "লেভেল")}</p>
            <p className="font-serif text-5xl leading-none">{n(me.level)}</p>
          </div>
          <div className="flex items-center gap-1.5 text-lg font-semibold">
            <Flame size={20} className="text-gold" aria-hidden /> {n(me.streak)}
            <span className="text-sm font-normal">{t("day streak", "দিনের ধারা")}</span>
          </div>
        </div>
        <div
          role="progressbar"
          aria-label={t("Level progress", "লেভেলের অগ্রগতি")}
          aria-valuenow={Math.round(levelPct)}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-4 h-2 overflow-hidden rounded-full bg-on-forest/25"
        >
          <div className="h-full rounded-full bg-gold" style={{ width: `${levelPct}%` }} />
        </div>
        <p className="mt-1.5 text-right text-xs tabular-nums">
          {n(me.xp)} / {n(me.nextXp)} XP
        </p>
      </div>

      <section className="mt-8">
        <SectionHead title={t("Today", "আজ")} />
        <ul className="flex flex-col gap-2">
          {dailyChallenges.map((c) => {
            const done = c.done >= c.total;
            return (
              <li key={c.id}>
                <Link href={c.href} className="card-hover flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
                  <span className={`grid size-10 shrink-0 place-items-center rounded-full ${done ? "bg-forest text-on-forest" : "bg-surface-2 text-ink-soft"}`}>
                    {done ? (
                      <>
                        <Check size={18} aria-hidden />
                        <span className="sr-only">{t("Done", "সম্পন্ন")}</span>
                      </>
                    ) : (
                      <span className="text-xs tabular-nums">{n(Math.round((c.done / c.total) * 100))}%</span>
                    )}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${done ? "text-ink-soft line-through" : ""}`}>{t(c.label, c.labelBn)}</p>
                    <Progress value={(c.done / c.total) * 100} className="mt-1.5" />
                  </div>
                  <Pill tone="gold">+{n(c.xp)} XP</Pill>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-8">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-lg font-semibold tracking-tight">{t("Badges", "ব্যাজ")}</h2>
          <span className="text-sm tabular-nums text-ink-soft">
            {n(earned)}/{n(badges.length)}
          </span>
        </div>
        <ul className="grid grid-cols-3 gap-3">
          {badges.map((b) => {
            const Icon = icons[b.icon];
            return (
              <li key={b.id}>
                <button
                  onClick={() => setOpen(b)}
                  aria-label={t(`${b.name}${b.earned ? "" : ", locked"}`, `${b.nameBn ?? b.name}${b.earned ? "" : ", লক করা"}`)}
                  className="card-hover flex h-full w-full flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-3 text-center text-xs shadow-xs"
                >
                  <span
                    className={`relative grid size-14 place-items-center rounded-full ${b.earned ? "bg-gold text-[#2a1f0a]" : "border border-dashed border-line-strong bg-surface-2 text-ink-soft"}`}
                  >
                    <Icon size={24} aria-hidden />
                    {!b.earned && <Lock size={14} aria-hidden className="absolute -bottom-0.5 -right-0.5 rounded-full bg-surface p-0.5" />}
                  </span>
                  <span className={`break-words ${b.earned ? "font-medium" : "text-ink-soft"}`}>{t(b.name, b.nameBn ?? b.name)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <Sheet open={open !== null} onClose={() => setOpen(null)} title={open ? t(open.name, open.nameBn ?? open.name) : ""}>
        {open && (
          <div className="text-center">
            {(() => {
              const Icon = icons[open.icon];
              return (
                <span className={`mx-auto grid size-20 place-items-center rounded-full ${open.earned ? "bg-gold text-[#2a1f0a]" : "bg-surface-2 text-ink-soft"}`}>
                  <Icon size={34} aria-hidden />
                </span>
              );
            })()}
            <p className="mt-4 text-body">{t(open.how, open.howBn ?? open.how)}</p>
            {open.earned ? (
              <Pill tone="forest" className="mt-3">
                <Check size={14} aria-hidden /> {t("Earned", "অর্জিত")}
              </Pill>
            ) : (
              <>
                <Progress value={open.progress ?? 0} className="mt-4" />
                <p className="mt-1 flex items-center justify-center gap-1 text-sm tabular-nums text-ink-soft">
                  <Lock size={12} aria-hidden /> {n(open.progress ?? 0)}%
                </p>
              </>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
