"use client";

// Community › Reviews (D-059, D-094): every reader's public reviews in one list, like Readers' highlights:
// Everyone (Popular by default) or Following (Recent by default), optionally one book (?book=).
// A private account's reviews show only to approved followers. Filters live in the URL
// (?who=&sort=&book=&video=1) so a filtered list can be shared and Back returns to it.

import { PenLine, Youtube } from "lucide-react";
import { Suspense } from "react";
import { openAdd } from "@/components/add-sheet";
import { useStableNow } from "@/components/clock";
import { useT } from "@/components/i18n";
import { BrowseFilters, BrowseList, useBrowse } from "@/components/social/browse-list";
import { CommunityHeader } from "@/components/social/community-nav";
import { ReviewCard } from "@/components/social/log-items";
import { nameOf } from "@/components/social/readers-store";
import { Button, Chip } from "@/components/ui";
import { shortAgo } from "@/lib/dates";

export default function ReviewsPage() {
  return (
    <Suspense>
      <Reviews />
    </Suspense>
  );
}

function Reviews() {
  const t = useT();
  const now = useStableNow(60_000);
  const b = useBrowse("reviews", "who");
  return (
    <>
      <CommunityHeader
        tab="reviews"
        action={
          <Button size="sm" className="min-h-10" onClick={() => openAdd("review")}>
            <PenLine size={16} aria-hidden /> {t("Write", "লিখুন")}
          </Button>
        }
      />
      <BrowseFilters b={b} pickTitle={t("Reviews of a book", "একটি বইয়ের রিভিউ")}>
        <Chip active={b.video} onClick={() => b.q.set({ video: b.video ? null : "1" })}>
          <Youtube size={15} aria-hidden /> {t("Video", "ভিডিও")}
        </Chip>
      </BrowseFilters>
      <BrowseList
        b={b}
        items={b.list.items.filter((i) => i.kind === "log" && b.mayShow(i.log.handle))}
        card={(i) => i.kind === "log" && <ReviewCard log={i.log} who={{ handle: i.log.handle, name: nameOf(i.log.handle) }} ago={shortAgo(i.at, now)} />}
        icon={PenLine}
        empty={[t("No reviews yet", "এখনো কোনো রিভিউ নেই"), t("No reviews from people you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো রিভিউ এখনো নেই")]}
      />
    </>
  );
}
