"use client";

// Home sections that are not cover rails (D-027, docs/10 §5.2): friends' activity strip,
// Illustrated Classics card, a rotating readers' highlight, Magazine lead, clubs this week,
// the fair / this-weekend card and the Season slot.

import { CalendarDays, Clock, Highlighter, MapPin, MessageSquare, PenLine, Star, Store, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useHighlights } from "@/components/highlights/highlights-store";
import { useStableNow } from "@/components/clock";
import { useFmt, useNum, useT } from "@/components/i18n";
import { addDays, dateParts, dayKey, dayNumber } from "@/lib/dates";
import { ClassicCard, classics } from "@/components/play/classics";
import { useCommunity } from "@/components/social/community-store";
import { useSocial } from "@/components/social/social-store";
import { Avatar, Rail } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import { type Club } from "@/lib/mock/clubs";
import { daysUntil, events, fairIsOn, fairsNow, todayIso } from "@/lib/mock/events";
import { type Highlight, friendHighlights } from "@/lib/mock/highlights";
import { seasonNow } from "@/lib/mock/home-editorial";
import { friendLogs } from "@/lib/mock/logs";
import { articles } from "@/lib/mock/magazine";
import { getPerson } from "@/lib/mock/people";
import { topics } from "@/lib/mock/social";

const day = () => dayNumber();

/** Friends' newest actions as avatars + verbs, not covers. */
export function FriendsStrip() {
  const t = useT();
  const n = useNum();
  const { stateOf } = useSocial();
  const now = useStableNow(60_000);
  const hours = (ago: string) => {
    const m = /^(\d+)([mhdw])/.exec(ago);
    if (!m) return 999;
    return Number(m[1]) * ({ m: 1 / 60, h: 1, d: 24, w: 168 } as const)[m[2] as "m" | "h" | "d" | "w"];
  };
  const items = [
    ...friendLogs
      .filter((l) => stateOf(l.handle) === "following")
      .map((l) => ({ key: l.id, handle: l.handle, bookId: l.bookId, kind: l.review ? ("review" as const) : ("read" as const), rating: l.rating, h: hours(l.ago), href: l.review ? `/review/${l.id}` : "/activity" })),
    ...friendHighlights
      .filter((h) => stateOf(h.handle) === "following" && h.visibility === "public")
      .map((h) => ({ key: h.id, handle: h.handle, bookId: h.bookId, kind: "highlight" as const, rating: undefined, h: (now - h.created) / 3_600_000, href: `/highlights/${h.id}` })),
  ]
    .sort((a, b) => a.h - b.h)
    .slice(0, 10);
  if (!items.length)
    return (
      <Link href="/community" className="block rounded-2xl border border-dashed border-line-strong/60 p-4 text-center text-sm text-ink-soft hover:bg-surface-2">
        {t("Follow readers to see what they read", "পাঠকদের ফলো করুন, তাঁদের পড়া দেখুন")}
      </Link>
    );
  const verb = { read: t("read", "পড়েছেন"), review: t("reviewed", "রিভিউ করেছেন"), highlight: t("highlighted", "হাইলাইট করেছেন") };
  const Icon = { read: Star, review: PenLine, highlight: Highlighter };
  return (
    <Rail bleed={false} className="gap-3 pb-1">
      {items.map((x) => {
        const who = getPerson(x.handle)?.name ?? x.handle;
        const b = getBook(x.bookId);
        const I = Icon[x.kind];
        return (
          <li key={x.key} className="w-36 shrink-0">
            <Link href={x.href} className="flex h-full flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3 shadow-xs hover:border-line-strong">
              <span className="flex items-center gap-2">
                <Avatar name={who} size="sm" />
                <span className="min-w-0 truncate text-sm font-medium">{who.split(" ")[0]}</span>
              </span>
              <span className="flex items-center gap-1 text-xs text-ink-soft">
                <I size={12} aria-hidden /> {verb[x.kind]}
                {x.kind === "read" && x.rating ? <span className="tabular-nums"> · {n(x.rating)}★</span> : null}
              </span>
              <span className="line-clamp-2 font-serif text-sm leading-snug">{b?.title}</span>
            </Link>
          </li>
        );
      })}
    </Rail>
  );
}

/** One classic a day, as a big card with scene art. */
export function ClassicsFeature() {
  const [id, c] = classics[day() % classics.length];
  return <ClassicCard id={id} c={c} big />;
}

/** A readers' highlight that changes on every visit. */
export function RotatingHighlight() {
  const t = useT();
  const { highlights } = useHighlights();
  const [pick, setPick] = useState<Highlight | null>(null);
  useEffect(() => {
    const ok = (h: Highlight) => !h.spoiler && h.visibility === "public" && !getPerson(h.handle)?.private;
    const pool = [...friendHighlights.filter(ok), ...highlights.filter(ok)];
    setPick(pool[Math.floor(Math.random() * pool.length)] ?? null);
    // Once per visit (mount).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!pick) return <div className="page-paper h-36" aria-hidden />;
  const b = getBook(pick.bookId);
  const who = pick.handle === "me" ? t("You", "আপনি") : getPerson(pick.handle)?.name ?? pick.handle;
  return (
    <figure className="page-paper px-5 pb-3 pt-5">
      <Link href={`/highlights/${pick.id}`} className="block hover:opacity-90">
        <blockquote className="font-serif text-xl leading-[2rem]">{pick.text}</blockquote>
      </Link>
      <figcaption className="mt-3 flex items-center justify-between gap-2 text-xs text-ink-soft">
        <span>
          {who}
          {pick.page ? ` · ${t("p.", "পৃ.")} ${pick.page}` : ""}
        </span>
        {b && (
          <Link href={bookHref(b.id)} className="truncate font-serif text-sm text-forest hover:underline">
            {b.title}
          </Link>
        )}
      </figcaption>
    </figure>
  );
}

/** Magazine lead article (image area + headline). */
export function MagazineLead() {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const a = articles[0];
  return (
    <Link href={`/magazine/${a.id}`} className="card-hover block overflow-hidden rounded-3xl shadow-sm" style={{ background: a.tint }}>
      <div className="px-5 pb-5 pt-14 text-[#f3eedd]">
        <p className="text-xs font-medium uppercase tracking-widest">{term(a.section)}</p>
        <p className="mt-1 break-words font-serif text-2xl leading-tight">{t(a.title, a.titleBn ?? a.title)}</p>
        <p className="mt-1 line-clamp-2 text-sm">{t(a.dek, a.dekBn ?? a.dek)}</p>
        <p className="mt-3 flex items-center gap-1 text-xs">
          <Clock size={13} aria-hidden /> {t(`${a.minutes} min`, `${n(a.minutes)} মিনিট`)}
        </p>
      </div>
    </Link>
  );
}

/** Clubs meeting in the next 7 days + one hot discussion. */
export function ClubsWeek() {
  const t = useT();
  const n = useNum();
  const fmt = useFmt();
  const c = useCommunity();
  // Which clubs meet "this week" needs the clock: day-level is enough, so use today's start.
  const now = Date.parse(`${dayKey()}T00:00:00+06:00`);
  const soon = c.clubs
    .filter((x: Club) => {
      const at = Date.parse(x.meeting.at);
      return at >= now - 3_600_000 && at - now <= 7 * 86_400_000;
    })
    .sort((a, b) => Date.parse(a.meeting.at) - Date.parse(b.meeting.at));
  const list = (soon.length ? soon : c.clubs).slice(0, 3);
  const hot = [...topics].sort((a, b) => b.replies - a.replies)[0];
  const room = hot?.room ? c.getRoom(hot.room) : undefined;
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {list.map((x) => {
          const b = getBook(x.bookId);
          return (
            <li key={x.id}>
              <Link href={`/clubs/${x.id}`} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 shadow-xs hover:border-line-strong">
                <span className="w-9 shrink-0">{b && <BookCover book={b} size="sm" fill />}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{x.name}</span>
                  <span className="flex items-center gap-1 text-xs text-ink-soft">
                    <CalendarDays size={12} aria-hidden />
                    {fmt.weekdayDay(x.meeting.at)}
                    <span>·</span>
                    <UsersRound size={12} aria-hidden /> {n(x.meeting.going)}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {hot && room && (
        <Link href={`/community/${room.id}`} className="flex items-start gap-2 rounded-2xl bg-surface-2 p-3 text-sm hover:brightness-95">
          <MessageSquare size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden />
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-forest">{room.name}</span>
            <span className="block font-medium">{hot.title}</span>
            <span className="text-xs text-ink-soft">
              {n(hot.replies)} {t("replies", "উত্তর")}
            </span>
          </span>
        </Link>
      )}
    </div>
  );
}

/** A fair running or within 14 days (nearest district first), else this weekend's events. */
export function useFairOrWeekend(district?: string) {
  const fair = fairsNow(14, district)[0];
  const today = todayIso();
  const dow = dateParts(today).wd; // Bangladesh weekend: Friday + Saturday
  const toFri = (5 - dow + 7) % 7;
  const fri = addDays(today, toFri);
  const sat = addDays(today, toFri + 1);
  const weekend = events.filter((e) => e.date >= today && (e.date === fri || e.date === sat) && e.type !== "Fair");
  return { fair, weekend };
}

export function FairOrWeekend({ district }: { district?: string }) {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const { fair, weekend } = useFairOrWeekend(district);
  if (fair) {
    const on = fairIsOn(fair);
    return (
      <Link href={fair.href ?? "/events"} className="stitch card-hover relative block overflow-hidden rounded-3xl p-5 text-white shadow-sm" style={{ background: "#b4235a" }}>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider">
          <Store size={14} aria-hidden /> {on ? t("On now", "চলছে") : t(`In ${daysUntil(fair.startsOn)} days`, `${n(daysUntil(fair.startsOn))} দিন পর`)}
        </p>
        <p className="mt-1 font-serif text-2xl leading-tight">{t(fair.name, fair.nameBn)}</p>
        <p className="mt-1 flex items-center gap-1 text-sm">
          <MapPin size={14} aria-hidden /> {fair.venue}, {term(fair.district)}
        </p>
      </Link>
    );
  }
  return (
    <ul className="flex flex-col gap-2">
      {weekend.slice(0, 3).map((e) => (
        <li key={e.id}>
          <Link href="/events" className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs hover:border-line-strong">
            <CalendarDays size={18} className="shrink-0 text-forest" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-serif">{e.title}</span>
              <span className="text-xs text-ink-soft">
                {term(e.type)} · {n(e.time)} · {term(e.area)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The one seasonal slot (Boi Mela, Boishakh, Eid, Victory Day, winter). */
export function SeasonSlot() {
  const t = useT();
  const s = seasonNow();
  if (!s) return null;
  return (
    <Link href={s.href} className="card-hover flex items-center gap-4 overflow-hidden rounded-3xl p-5 text-white shadow-sm" style={{ background: s.tint }}>
      <span className="min-w-0 flex-1">
        <span className="block font-serif text-2xl leading-tight">{t(s.en, s.bn)}</span>
        <span className="mt-1 block text-sm opacity-95">{t(...s.blurb)}</span>
      </span>
      <span className="flex shrink-0 -space-x-6" aria-hidden>
        {s.bookIds.map((id, i) => {
          const b = getBook(id);
          return b ? (
            <span key={id} className="w-14 shadow-lg" style={{ rotate: `${(i - 1) * 6}deg` }}>
              <BookCover book={b} size="sm" fill />
            </span>
          ) : null;
        })}
      </span>
    </Link>
  );
}
