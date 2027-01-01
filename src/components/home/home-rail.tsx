"use client";

// The right rail's blocks below Explore (D-059): shortcuts to my publisher pages and groups, and the ad slot.
// Wide screens only; on phones Home shows the Explore row instead (ExploreRow).

import { BookOpen, Building2, Megaphone } from "lucide-react";
import Link from "@/components/link";
import { useT } from "@/components/i18n";
import { GroupIcon, groupHref, useBooks } from "@/components/groups/parts";
import { useMe } from "@/components/me-store";
import { useRead } from "@/components/social/use-read";
import { useMyPublishers } from "@/components/studio/my-publishers";
import { DemoBadge } from "@/components/ui";
import { useRailShown } from "@/components/use-rail-shown";
import { type GroupList, isIn } from "@/lib/groups";
import { publisherHref } from "@/lib/links";

/** The publishers I am on the team of. */
function MyPublisherLinks() {
  const t = useT();
  const list = useMyPublishers();
  if (!list.length) return null;
  return (
    <section aria-labelledby="rail-publishers" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
      <h2 id="rail-publishers" className="px-3 pb-1 pt-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
        {t("Your publisher pages", "আপনার প্রকাশনী")}
      </h2>
      <ul>
        {list.map((p) => (
          <li key={p.id}>
            <Link href={`${publisherHref(p.slug ?? p.id)}?tab=manage`} className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-sm font-medium hover:bg-surface-2">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-forest-soft text-forest">
                <Building2 size={16} aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RailShortcuts() {
  if (!useRailShown()) return null;
  return (
    <>
      <MyPublisherLinks />
      <MyGroupLinks />
    </>
  );
}

/** My groups, the last active first, with the book each is reading. */
function MyGroupLinks() {
  const t = useT();
  const me = useMe();
  const { data } = useRead<GroupList>(me ? "/api/groups" : null);
  const items = (data?.mine ?? []).filter((g) => isIn(g.me)).slice(0, 5);
  const book = useBooks(items.map((g) => g.bookId));
  if (!items.length) return null;
  return (
    <section aria-labelledby="rail-mine" className="rounded-2xl border border-line bg-surface p-2 shadow-xs">
      <h2 id="rail-mine" className="px-3 pb-1 pt-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
        {t("Your groups", "আপনার গ্রুপ")}
      </h2>
      <ul>
        {items.map((g) => (
          <li key={g.id}>
            <Link href={groupHref(g.id)} className="flex min-h-12 items-center gap-3 rounded-xl px-3 py-1.5 text-sm hover:bg-surface-2">
              <GroupIcon g={g} size="size-8 text-sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{g.name}</span>
                {book(g.bookId) && (
                  <span className="flex items-center gap-1 text-xs text-ink-soft">
                    <BookOpen size={11} className="shrink-0" aria-hidden /> <span className="truncate">{book(g.bookId)!.title}</span>
                  </span>
                )}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** One ad slot, labelled as an ad; sample until there are advertisers. None beside a page marked `data-no-ads` (sacred texts). */
export function RailAd() {
  const t = useT();
  return (
    <aside aria-label={t("Advertisement", "বিজ্ঞাপন")} className="rounded-2xl border border-dashed border-line-strong/60 bg-surface-2/50 p-4 [body:has([data-no-ads])_&]:hidden">
      <p className="flex items-center justify-between text-2xs font-semibold uppercase tracking-wider text-ink-soft">
        {t("Ad", "বিজ্ঞাপন")}
        <DemoBadge />
      </p>
      <p className="mt-2 flex items-center gap-2 font-medium">
        <Megaphone size={16} className="text-forest" aria-hidden /> {t("Your book here", "এখানে আপনার বই")}
      </p>
      <p className="mt-1 text-xs text-ink-soft">{t("Publishers and bookshops reach readers of Bangla books.", "প্রকাশক ও বইয়ের দোকান বাংলা বইয়ের পাঠকদের কাছে পৌঁছান।")}</p>
      <Link href="/publishers" className="mt-2 inline-block text-xs font-medium text-forest hover:underline">
        {t("Advertise", "বিজ্ঞাপন দিন")}
      </Link>
    </aside>
  );
}
