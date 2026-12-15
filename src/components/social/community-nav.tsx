"use client";

// Community's sub-tabs (D-059): one bar shared by every Community page, so Activity, Reviews,
// Highlights, Readers, Groups, Clubs and Pieces read as one place. Each tab is its own URL
// (deep links, Back and filters in the query keep working); this bar only links between them.

import { Activity, BookOpenCheck, Feather, Highlighter, MessagesSquare, PenLine, UsersRound } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { PageTitle } from "@/components/ui";

export type CommunityTab = "activity" | "reviews" | "highlights" | "readers" | "groups" | "clubs" | "pieces";

export const COMMUNITY_TABS: { id: CommunityTab; href: string; en: string; bn: string; icon: typeof Activity }[] = [
  { id: "activity", href: "/community", en: "Activity", bn: "অ্যাক্টিভিটি", icon: Activity },
  { id: "reviews", href: "/reviews", en: "Reviews", bn: "রিভিউ", icon: PenLine },
  { id: "highlights", href: "/highlights/browse", en: "Highlights", bn: "হাইলাইট", icon: Highlighter },
  { id: "pieces", href: "/pieces", en: "Pieces", bn: "রচনা", icon: Feather },
  { id: "readers", href: "/community?tab=readers", en: "Readers", bn: "পাঠক", icon: UsersRound },
  { id: "groups", href: "/community?tab=groups", en: "Groups", bn: "গ্রুপ", icon: MessagesSquare },
  { id: "clubs", href: "/community?tab=clubs", en: "Clubs", bn: "ক্লাব", icon: BookOpenCheck },
];

/** "Community" title plus the sub-tab bar; `action` sits on the title row. */
export function CommunityHeader({ tab, action }: { tab: CommunityTab; action?: React.ReactNode }) {
  const t = useT();
  return (
    <>
      <div className="relative">
        <Kalka className="pointer-events-none absolute -top-2 right-2 h-20 w-16 text-rose opacity-15" />
        <PageTitle action={action}>{t("Community", "কমিউনিটি")}</PageTitle>
      </div>
      <CommunityNav tab={tab} />
    </>
  );
}

/**
 * Icon tiles that stay under the top edge while the page scrolls: two rows (4 + 3) on phones so every
 * tab shows, one row from sm up.
 */
export function CommunityNav({ tab }: { tab: CommunityTab }) {
  const t = useT();
  const strip = useRef<HTMLUListElement>(null);

  // Keep the current tab in view (scroll the strip only, never the page).
  useLayoutEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>('[aria-current="page"]');
    const s = strip.current;
    if (!el || !s) return;
    if (el.offsetLeft < s.scrollLeft || el.offsetLeft + el.offsetWidth > s.scrollLeft + s.clientWidth)
      s.scrollLeft = el.offsetLeft - s.clientWidth / 2 + el.offsetWidth / 2;
  }, [tab]);

  return (
    <nav aria-label={t("Community", "কমিউনিটি")} className="sticky top-0 z-30 -mx-4 mb-5 bg-bg/90 py-2 backdrop-blur-md lg:-mx-8">
      <ul ref={strip} className="no-scrollbar grid grid-cols-4 gap-2 px-4 sm:flex sm:overflow-x-auto lg:px-8">
        {COMMUNITY_TABS.map(({ id, href, en, bn, icon: Icon }) => {
          const on = id === tab;
          return (
            <li key={id} className="min-w-0 sm:shrink-0">
              <Link
                href={href}
                aria-current={on ? "page" : undefined}
                className={`flex h-14 w-full flex-col items-center justify-center gap-1 rounded-2xl border px-1 text-xs transition-colors sm:h-16 sm:w-[4.75rem] ${
                  on
                    ? "border-forest bg-forest font-semibold text-on-forest shadow-sm"
                    : "border-line bg-surface text-ink-soft shadow-xs hover:border-line-strong hover:text-ink"
                }`}
              >
                <Icon size={20} strokeWidth={on ? 2.25 : 1.75} aria-hidden />
                <span className="max-w-full truncate">{t(en, bn)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
