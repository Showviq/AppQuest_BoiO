"use client";

import { Crown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { Avatar, BackButton, PageTitle, Tabs } from "@/components/ui";
import { leaderboards, myRank } from "@/lib/mock/play";
import { groupNum } from "@/lib/dates";

type Board = keyof typeof leaderboards;

export default function Leaderboard() {
  const [tab, setTab] = useState<Board>("global");
  const t = useT();
  const n = useNum();
  const { lang } = useLang();
  const xp = (v: number) => n(groupNum(v, "en", lang === "bn" ? "indian" : "intl"));
  const tabs = [
    { id: "global", label: t("Global", "সবাই") },
    { id: "friends", label: t("Friends", "বন্ধুরা") },
    { id: "weekly", label: t("This week", "এই সপ্তাহ") },
  ] as const;
  const list = leaderboards[tab];
  const podium = [list[1], list[0], list[2]].filter(Boolean);
  const mine = myRank[tab];

  return (
    <>
      <BackButton href="/achievements" />
      <PageTitle>{t("Leaderboard", "লিডারবোর্ড")}</PageTitle>
      <Tabs tabs={tabs} value={tab} onChange={setTab} label={t("Leaderboard", "লিডারবোর্ড")} />

      <ol className="mt-2 flex items-end justify-center gap-3" aria-label={t("Top 3", "সেরা ৩")}>
        {podium.map((r) => {
          const place = list.indexOf(r) + 1;
          const h = { 1: "h-28", 2: "h-20", 3: "h-14" }[place];
          return (
            <li key={r.handle} className="flex w-24 min-w-0 flex-col items-center">
              {place === 1 && <Crown size={20} className="mb-1 text-gold" aria-hidden />}
              <Link href={`/u/${r.handle}`} className="group flex w-full min-w-0 flex-col items-center rounded-xl">
                <Avatar name={r.name} size={place === 1 ? "lg" : "md"} />
                <span className="mt-1 w-full truncate text-center text-sm font-medium group-hover:text-forest group-hover:underline underline-offset-4">
                  {r.name}
                </span>
              </Link>
              <span className="text-xs tabular-nums text-ink-soft">{xp(r.xp)} XP</span>
              <div
                aria-label={t(`Place ${place}`, `${n(place)} নম্বর`)}
                className={`mt-2 grid w-full place-items-center rounded-t-xl bg-forest-soft font-serif text-2xl text-forest ${h}`}
              >
                {n(place)}
              </div>
            </li>
          );
        })}
      </ol>

      <ol className="mt-6 divide-y divide-line">
        {list.slice(3).map((r, k) => (
          <li key={r.handle}>
            <Link href={`/u/${r.handle}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
              <span className="w-6 shrink-0 text-center text-sm tabular-nums text-ink-soft">{n(k + 4)}</span>
              <Avatar name={r.name} size="sm" />
              <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-ink-soft">{xp(r.xp)} XP</span>
            </Link>
          </li>
        ))}
      </ol>

      {/* Your rank stays visible above the bottom nav. */}
      <div className="sticky bottom-[calc(5rem+var(--player-h,0px))] mt-6 flex items-center gap-3 rounded-2xl border border-forest bg-forest-soft px-4 py-3 shadow-md lg:bottom-[calc(1rem+var(--player-h,0px))]">
        <span className="w-8 shrink-0 text-center font-semibold tabular-nums text-forest">#{n(mine.rank)}</span>
        <Avatar name="You" size="sm" />
        <span className="min-w-0 flex-1 font-semibold">{t("You", "আপনি")}</span>
        <span className="shrink-0 text-sm tabular-nums">{xp(mine.xp)} XP</span>
      </div>
    </>
  );
}
