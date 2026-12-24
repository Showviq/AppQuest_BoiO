"use client";

// Community › Highlights (D-027, D-059, D-094): public highlights by everyone or by people I follow,
// Popular (most hearts, last 30 days; default for Everyone) or Recent (default for Following),
// optionally one book (?book=). Private highlights never show
// here; a private account's only to approved followers. Filters live in the URL
// (?tab=&sort=&book=) so a filtered list can be shared and Back returns to it.

import { Highlighter } from "lucide-react";
import Link from "next/link";
import { Suspense } from "react";
import { buttonClass } from "@/components/button-class";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { isPublic, useHighlights } from "@/components/highlights/highlights-store";
import { useT } from "@/components/i18n";
import { BrowseFilters, BrowseList, useBrowse } from "@/components/social/browse-list";
import { CommunityHeader } from "@/components/social/community-nav";
import type { ActivityItem } from "@/lib/activity";

export default function BrowseHighlightsPage() {
  return (
    <Suspense>
      <BrowseHighlights />
    </Suspense>
  );
}

function BrowseHighlights() {
  const t = useT();
  const b = useBrowse("highlights", "tab");
  const { highlights, server } = useHighlights();
  // Mine as they are now: edited, made private or deleted a moment ago, or just added.
  const items = b.list.items.flatMap((i): ActivityItem[] => {
    if (i.kind !== "highlight" || !b.mayShow(i.highlight.handle)) return [];
    if (i.highlight.handle !== "me" || !server) return [i];
    const mine = highlights.find((h) => h.id === i.id);
    return mine && isPublic(mine) ? [{ ...i, highlight: { ...i.highlight, ...mine } }] : [];
  });
  const listed = new Set(items.map((i) => i.id));
  const added = highlights
    .filter((h) => server && b.who === "everyone" && b.list.ready && h.created > b.list.loadedAt && isPublic(h) && !listed.has(h.id) && (!b.book || h.bookId === b.book))
    .map((h): ActivityItem => ({ kind: "highlight", id: h.id, at: h.created, highlight: { ...h, hearts: 0 } }));
  return (
    <>
      <CommunityHeader
        tab="highlights"
        action={
          <Link href="/highlights" className={buttonClass("outline", "sm", "min-h-10")}>
            <Highlighter size={16} aria-hidden /> {t("Mine", "আমার")}
          </Link>
        }
      />
      <BrowseFilters b={b} pickTitle={t("Highlights of a book", "একটি বইয়ের হাইলাইট")} />
      <BrowseList
        b={b}
        items={[...added, ...items]}
        card={(i) => i.kind === "highlight" && <HighlightCard h={i.highlight} showBook={!b.book} />}
        icon={Highlighter}
        empty={[t("No highlights yet", "এখনো কোনো হাইলাইট নেই"), t("No highlights from people you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো হাইলাইট এখনো নেই")]}
      />
    </>
  );
}
