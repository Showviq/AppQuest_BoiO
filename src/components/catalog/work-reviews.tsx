"use client";

// All reviews of one book (/book/<slug>/reviews): Popular (hearts) | Recent, kept in the URL
// (?sort=) so the list can be shared and Back returns to it; Show more loads 10 at a time.

import { MessageSquareText } from "lucide-react";
import { useState } from "react";
import { type SaySort, SortToggle, reviewTime, useSorted } from "@/components/catalog/readers-say";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useNum, useT } from "@/components/i18n";
import { type AnyLog, ReviewCard } from "@/components/log/review-card";
import { useSocial } from "@/components/social/social-store";
import { BackButton, Button, EmptyState, PageTitle } from "@/components/ui";
import { reviewsFor, useReaders } from "@/components/social/readers-store";

const PAGE = 10;

export function WorkReviews({ workId, title, href }: { workId: string; title: string; href: string }) {
  const t = useT();
  const num = useNum();
  const q = useQueryState();
  const sorted = useSorted();
  const { logs } = useSocial();
  useReaders();
  const [shown, setShown] = useState(PAGE);
  const sort: SaySort = q.get("sort") === "recent" ? "recent" : "popular";
  const mine: AnyLog[] = logs.filter((l) => l.bookId === workId && l.review).map((l) => ({ ...l, handle: "me" }));
  const list = sorted([...mine, ...reviewsFor(workId)], "log", sort, reviewTime);

  return (
    <>
      <BackButton href={href} />
      <PageTitle action={list.length > 1 ? <SortToggle value={sort} onChange={(v) => { setShown(PAGE); q.set({ sort: v }); }} /> : undefined}>
        {t("Reviews", "রিভিউ")} <span className="font-serif text-ink-soft">· {title}</span>
      </PageTitle>
      {list.length === 0 ? (
        <EmptyState icon={MessageSquareText} title={t("No reviews yet", "এখনো কোনো রিভিউ নেই")} />
      ) : (
        <div className="divide-y divide-line">
          {list.slice(0, shown).map((r) => (
            <ReviewCard key={r.id} log={r} />
          ))}
        </div>
      )}
      {list.length > shown && (
        <Button variant="outline" className="mx-auto mt-5 flex" onClick={() => setShown((n) => n + PAGE)}>
          {t("Show more", "আরও দেখুন")} · {num(list.length - shown)}
        </Button>
      )}
    </>
  );
}
