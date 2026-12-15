"use client";

// The right rail's blocks below Explore (D-059): shortcuts to my groups and clubs, and the ad slot.
// Wide screens only; on phones Home shows the Explore row instead (ExploreRow).

import { CalendarDays, Megaphone, UsersRound } from "lucide-react";
import Link from "next/link";
import { BookCover } from "@/components/book-cover";
import { useFmt, useT } from "@/components/i18n";
import { useCommunity } from "@/components/social/community-store";
import { GroupIcon } from "@/components/social/community-ui";
import { DemoBadge } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

const head = "px-3 pb-1 pt-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";
const isIn = (s: string) => s === "member" || s === "mod" || s === "admin";

/** My groups and clubs, clubs by their next meeting first. */
export function RailShortcuts() {
  const t = useT();
  const fmt = useFmt();
  const c = useCommunity();
  const clubs = c.clubs.filter((x) => isIn(c.clubState(x))).sort((a, b) => Date.parse(a.meeting.at) - Date.parse(b.meeting.at));
  const groups = c.rooms.filter((r) => isIn(c.groupState(r)));
  const items = [
    ...clubs.map((x) => ({ id: `c-${x.id}`, href: `/clubs/${x.id}`, name: x.name, sub: fmt.weekdayDay(x.meeting.at), club: x })),
    ...groups.map((r) => ({ id: `g-${r.id}`, href: `/community/${r.id}`, name: r.name, sub: null, room: r })),
  ].slice(0, 5);
  if (!items.length) return null;
  return (
    <section aria-labelledby="rail-mine" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
      <h2 id="rail-mine" className={head}>
        {t("Your groups and clubs", "আপনার গ্রুপ ও ক্লাব")}
      </h2>
      <ul>
        {items.map((x) => {
          const book = "club" in x && x.club ? getBook(x.club.bookId) : undefined;
          return (
            <li key={x.id}>
              <Link href={x.href} className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-sm hover:bg-surface-2">
                {"room" in x && x.room ? (
                  <GroupIcon room={x.room} size="size-8 text-sm" />
                ) : (
                  <span className="w-8 shrink-0">{book ? <BookCover book={book} size="sm" fill /> : <UsersRound size={16} aria-hidden />}</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{x.name}</span>
                  {x.sub && (
                    <span className="flex items-center gap-1 text-xs text-ink-soft">
                      <CalendarDays size={11} aria-hidden /> {x.sub}
                    </span>
                  )}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One ad slot, labelled as an ad; sample until there are advertisers. */
export function RailAd() {
  const t = useT();
  return (
    <aside aria-label={t("Advertisement", "বিজ্ঞাপন")} className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-2/50 p-4">
      <p className="flex items-center justify-between text-2xs font-semibold uppercase tracking-wider text-ink-soft">
        {t("Ad", "বিজ্ঞাপন")}
        <DemoBadge />
      </p>
      <p className="mt-2 flex items-center gap-2 font-medium">
        <Megaphone size={16} className="text-forest" aria-hidden /> {t("Your book here", "এখানে আপনার বই")}
      </p>
      <p className="mt-1 text-xs text-ink-soft">{t("Publishers and bookshops reach readers of Bangla books.", "প্রকাশক ও বইয়ের দোকান বাংলা বইয়ের পাঠকদের কাছে পৌঁছান।")}</p>
      <Link href="/partner" className="mt-2 inline-block text-xs font-medium text-forest hover:underline">
        {t("Advertise", "বিজ্ঞাপন দিন")}
      </Link>
    </aside>
  );
}
