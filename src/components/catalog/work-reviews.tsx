"use client";

// All reviews of one book (/book/<slug>/reviews): Popular (hearts) | Recent, kept in the URL
// (?sort=) so the list can be shared and Back returns to it; more load as I scroll. Mine first.

import { MessageSquareText } from "lucide-react";
import { AutoMore, SkeletonCards } from "@/components/auto-more";
import { type SaySort, SortToggle, useBookList } from "@/components/catalog/readers-say";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useT } from "@/components/i18n";
import { type AnyLog, ReviewCard } from "@/components/log/review-card";
import { useLibrary } from "@/components/library-store";
import { logsOf } from "@/components/social/use-items";
import { BackButton, EmptyState, PageTitle } from "@/components/ui";

export function WorkReviews({ workId, title, href }: { workId: string; title: string; href: string }) {
  const t = useT();
  const q = useQueryState();
  const { logs } = useLibrary();
  const sort: SaySort = q.get("sort") === "recent" ? "recent" : "popular";
  const { items, next, ready, busy, failed, more, retry } = useBookList("reviews", workId, sort);
  const mine: AnyLog[] = logs.filter((l) => l.bookId === workId && l.review).map((l) => ({ ...l, handle: "me" }));
  const list: AnyLog[] = [...mine, ...logsOf(items)];

  return (
    <>
      <BackButton href={href} />
      <PageTitle action={list.length > 1 || !ready ? <SortToggle value={sort} onChange={(v) => q.set({ sort: v })} /> : undefined}>
        {t("Reviews", "রিভিউ")} <span className="font-serif text-ink-soft">· {title}</span>
      </PageTitle>
      {list.length === 0 && ready ? (
        <EmptyState icon={MessageSquareText} title={t("No reviews yet", "এখনো কোনো রিভিউ নেই")} />
      ) : (
        <div className="divide-y divide-line">
          {list.map((r) => (
            <ReviewCard key={r.id} log={r} />
          ))}
        </div>
      )}
      {!ready && !failed && <SkeletonCards rows={3} />}
      {(next || failed) && (
        <AutoMore onMore={ready ? more : retry} busy={busy} failed={failed}>
          <SkeletonCards rows={2} className="mt-3" />
        </AutoMore>
      )}
    </>
  );
}
