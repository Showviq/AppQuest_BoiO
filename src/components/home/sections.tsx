"use client";

// Home sections that are not cover rails (D-027, docs/10 §5.2): friends' activity strip,
// Illustrated Classics card, readers' highlights, reviews and authors' pieces (one-card rails), Magazine lead,
// the fair / this-weekend card and the Season slot.

import { BadgeCheck, BookOpenText, CalendarDays, Feather, Megaphone, NotebookPen, Clock, Highlighter, MapPin, PenLine, Star, Store } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useVisibleHighlights } from "@/components/highlights/highlights-store";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { useMyAvatar } from "@/components/me-store";
import { HeartButton } from "@/components/social/hearts";
import { Stars } from "@/components/stars";
import { baseHearts } from "@/lib/mock/hearts";
import { useStableNow } from "@/components/clock";
import { useNum, useT } from "@/components/i18n";
import { addDays, dateParts, dayNumber } from "@/lib/dates";
import { ClassicCard, classics } from "@/components/play/classics";
import { ClassicCard as FamousPieceCard, useClassics } from "@/components/pieces/classics";
import { Writer, pieceFormLabel, postHref } from "@/components/social/author-posts";
import { usePosts } from "@/components/social/posts-store";
import { useSocial } from "@/components/social/social-store";
import { Avatar, Rail, Skeleton } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook } from "@/lib/mock-data";
import { daysUntil, events, fairIsOn, fairsNow, todayIso } from "@/lib/mock/events";
import type { Highlight } from "@/lib/mock/highlights";
import { seasonNow } from "@/lib/mock/home-editorial";
import { articles } from "@/lib/mock/magazine";
import { allLogs, getPerson, useReaders } from "@/components/social/readers-store";

const day = () => dayNumber();

/** Readers' highlights and reviews on Home: the most hearted POOL, of which SHOWN are drawn each visit. */
const POOL = 30;
const SHOWN = 10;

/**
 * `n` items drawn at random from `pool` (best first in the pool, so a small pool shows its best), a new
 * draw on every visit so Home's content changes. Before mount: the first `n`, so the server and the
 * browser render the same thing.
 */
function useFreshPick<T extends { id: string }>(pool: T[], n: number): T[] {
  const [seed, setSeed] = useState<number | null>(null);
  useEffect(() => setSeed(Math.random()), []);
  if (seed === null || pool.length <= 1) return pool.slice(0, n);
  // Weighted toward the top of the pool: each item's key is rank-scaled noise.
  let x = Math.floor(seed * 2 ** 31) || 1;
  const rand = () => ((x = (x * 48271) % 2147483647) / 2147483647);
  return pool
    .map((item, i) => ({ item, key: rand() * (1 + i / pool.length) }))
    .sort((a, b) => a.key - b.key)
    .slice(0, n)
    .map((p) => p.item);
}

/**
 * New from following (D-059): the newest from people and authors I follow, a summary of Community ›
 * Activity: reads, reviews and highlights of readers, and authors' updates, notes, excerpts and pieces.
 */
export function FriendsStrip() {
  const t = useT();
  const n = useNum();
  const { stateOf } = useSocial();
  const { posts } = usePosts("who=following&limit=12");
  const now = useStableNow(60_000);
  useReaders();
  const { others } = useVisibleHighlights();
  type Item = { key: string; who: string; author: boolean; kind: Kind; line?: string; rating?: number; h: number; href: string };
  const items: Item[] = [
    ...allLogs()
      .filter((l) => stateOf(l.handle) === "following")
      .map((l) => ({
        key: l.id,
        who: getPerson(l.handle)?.name ?? l.handle,
        author: false,
        kind: l.review ? ("review" as const) : ("read" as const),
        line: getBook(l.bookId)?.title,
        rating: l.rating,
        h: (now - l.created) / 3_600_000,
        href: l.review ? `/review/${l.id}` : "/community",
      })),
    ...others
      .filter((h) => stateOf(h.handle) === "following" && h.visibility === "public")
      .map((h) => ({
        key: h.id,
        who: getPerson(h.handle)?.name ?? h.handle,
        author: false,
        kind: "highlight" as const,
        line: getBook(h.bookId)?.title,
        h: (now - h.created) / 3_600_000,
        href: `/highlights/${h.id}`,
      })),
    ...posts.map((p) => ({
      key: p.id,
      who: t(p.author.nameEn, p.author.name),
      author: !p.author.demo,
      kind: p.kind === "piece" ? (p.form ?? ("poem" as const)) : p.kind,
      line: p.title ?? p.body.split("\n")[0],
      h: (now - p.created) / 3_600_000,
      href: postHref(p),
    })),
  ]
    .sort((a, b) => a.h - b.h)
    .slice(0, 12);
  if (!items.length)
    return (
      <Link href="/community?tab=readers" className="block rounded-2xl border border-dashed border-line-strong/60 p-4 text-center text-sm text-ink-soft hover:bg-surface-2">
        {t("Follow readers and authors to see what they share", "পাঠক ও লেখকদের ফলো করুন, তাঁদের খবর দেখুন")}
      </Link>
    );
  return (
    <Rail bleed={false} className="gap-3 pb-1">
      {items.map((x) => {
        const [en, bn, I] = KINDS[x.kind];
        return (
          <li key={x.key} className="w-36 shrink-0">
            <Link href={x.href} className="flex h-full flex-col gap-1.5 rounded-2xl border border-line bg-surface p-3 shadow-xs hover:border-line-strong">
              <span className="flex items-center gap-2">
                <Avatar name={x.who} size="sm" />
                <span className="min-w-0 truncate text-sm font-medium">{x.author ? x.who : x.who.split(" ")[0]}</span>
                {x.author && <BadgeCheck size={13} className="-ml-1 shrink-0 text-forest" aria-label={t("Author", "লেখক")} />}
              </span>
              <span className="flex items-center gap-1 text-xs text-ink-soft">
                <I size={12} aria-hidden /> {t(en, bn)}
                {x.kind === "read" && x.rating ? <span className="tabular-nums"> · {n(x.rating)}★</span> : null}
              </span>
              <span className="line-clamp-2 font-serif text-sm leading-snug">{x.line}</span>
            </Link>
          </li>
        );
      })}
    </Rail>
  );
}

type Kind = "read" | "review" | "highlight" | "note" | "update" | "excerpt" | "poem" | "story" | "essay";
const KINDS: Record<Kind, [string, string, typeof Star]> = {
  read: ["read", "পড়েছেন", Star],
  review: ["reviewed", "রিভিউ করেছেন", PenLine],
  highlight: ["highlighted", "হাইলাইট করেছেন", Highlighter],
  note: ["wrote a note", "নোট লিখেছেন", NotebookPen],
  update: ["posted an update", "আপডেট দিয়েছেন", Megaphone],
  excerpt: ["shared an excerpt", "অংশবিশেষ দিয়েছেন", BookOpenText],
  poem: ["posted a poem", "কবিতা দিয়েছেন", Feather],
  story: ["posted a story", "গল্প দিয়েছেন", Feather],
  essay: ["posted an essay", "প্রবন্ধ দিয়েছেন", Feather],
};

/** One classic a day, as a big card with scene art. */
export function ClassicsFeature() {
  const [id, c] = classics[day() % classics.length];
  return <ClassicCard id={id} c={c} big />;
}

/** The highlights Home may show, most hearted first; Home leaves the section out when there are none. */
export function useHighlightPool(): Highlight[] {
  const { mine: highlights, others } = useVisibleHighlights();
  const ok = (h: Highlight) => !h.spoiler && h.visibility === "public" && h.handle !== "me" && !getPerson(h.handle)?.private;
  return [...new Map([...others, ...highlights].filter(ok).map((h) => [h.id, h])).values()]
    .sort((a, b) => baseHearts("highlight", b.id) - baseHearts("highlight", a.id) || a.id.localeCompare(b.id))
    .slice(0, POOL);
}

/**
 * From readers' highlights (D-028): public, non-spoiler highlights of other readers, most hearted
 * first, as a rail that moves one card at a time. The start rotates on every visit (after mount,
 * so the server and browser render the same first card).
 */
export function ReadersHighlightsRail() {
  const t = useT();
  const list = useFreshPick(useHighlightPool(), SHOWN);
  if (list.length === 0) return <div className="page-paper h-36" aria-hidden />;
  return (
    <Rail step="card" className="gap-3 pb-2 pt-1" label={t("Readers' highlights", "পাঠকদের হাইলাইট")}>
      {list.map((h) => (
        <li key={h.id} className="w-[85%] shrink-0 sm:w-80">
          <HighlightCard h={h} compact />
        </li>
      ))}
    </Rail>
  );
}

/**
 * From readers' reviews (D-028): popular reviews of other readers, spoilers left out, as a rail
 * that moves one card at a time. A card: small cover, book, stars, three lines of the review,
 * the reviewer (small) and the hearts. Tapping opens the review page.
 */
export function ReadersReviewsRail() {
  const t = useT();
  const myAvatar = useMyAvatar();
  useReaders();
  const pool = allLogs()
    .filter((r) => r.review && !r.spoiler && !getPerson(r.handle)?.private)
    .sort((a, b) => baseHearts("log", b.id) - baseHearts("log", a.id) || a.id.localeCompare(b.id))
    .slice(0, POOL);
  const reviews = useFreshPick(pool, SHOWN);
  if (reviews.length === 0) return null;
  return (
    <Rail step="card" className="gap-3 pb-2 pt-1" label={t("Readers' reviews", "পাঠকদের রিভিউ")}>
      {reviews.map((r) => {
        const b = getBook(r.bookId);
        const who = getPerson(r.handle)?.name ?? r.handle;
        return (
          <li key={r.id} className="w-[85%] shrink-0 sm:w-80">
            <article className="flex h-full flex-col rounded-2xl border border-line bg-surface p-4 shadow-xs">
              <Link href={`/review/${r.id}`} className="group flex flex-1 gap-3" aria-label={t(`Review of ${b?.titleAlt ?? ""} by ${who}`, `${b?.title ?? ""}: ${who}-এর রিভিউ`)}>
                {b && (
                  <span className="w-12 shrink-0">
                    <BookCover book={b} size="sm" fill />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  {b && <span className="block truncate font-serif text-sm text-ink group-hover:underline">{b.title}</span>}
                  {r.rating ? <Stars value={r.rating} size={12} /> : null}
                  <span className="mt-1 line-clamp-3 block break-words text-sm leading-relaxed text-ink">{r.review}</span>
                </span>
              </Link>
              <div className="mt-2 flex items-center gap-2 text-xs text-ink-soft">
                <Link href={`/u/${r.handle}`} className="flex min-w-0 items-center gap-1.5 hover:text-ink">
                  <Avatar name={who} size="xs" src={r.handle === "me" ? myAvatar : undefined} />
                  <span className="truncate">{who}</span>
                </Link>
                <HeartButton kind="log" id={r.id} className="ml-auto" />
              </div>
            </article>
          </li>
        );
      })}
    </Rail>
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

/**
 * New pieces (D-059): poems, stories and essays authors posted, newest first, as one-card rails that
 * open the piece; famous pieces (marked Classic) follow while there are few.
 */
export function PiecesRail() {
  const t = useT();
  const { posts, ready } = usePosts("kind=piece&limit=8");
  const classics = useClassics();
  if (!ready || !classics) return <Skeleton className="h-44 rounded-2xl" />;
  return (
    <Rail step="card" className="gap-3 pb-2 pt-1" label={t("New pieces", "নতুন রচনা")}>
      {posts.map((p) => {
        return (
          <li key={p.id} className="w-[85%] shrink-0 sm:w-80">
            <Link href={postHref(p)} className="card-hover flex h-full flex-col rounded-2xl border border-line bg-surface p-4 shadow-xs">
              <span className="text-2xs font-semibold uppercase tracking-wider text-forest">{p.form ? t(...pieceFormLabel[p.form]) : t("Piece", "রচনা")}</span>
              {p.title && <span className="mt-1 font-serif text-lg leading-snug">{p.title}</span>}
              <span className="mt-1 line-clamp-3 whitespace-pre-line break-words font-serif text-sm leading-relaxed text-ink-soft">{p.body}</span>
              <Writer author={p.author} link={false} className="mt-auto pt-2 text-xs font-medium" />
            </Link>
          </li>
        );
      })}
      {classics.slice(0, Math.max(0, 6 - posts.length)).map((p) => (
        <li key={p.id} className="w-[85%] shrink-0 sm:w-80">
          <FamousPieceCard piece={p} />
        </li>
      ))}
    </Rail>
  );
}
