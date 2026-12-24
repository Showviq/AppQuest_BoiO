"use client";

// Community › Reviews (D-059): every reader's public reviews in one list, like Readers' highlights:
// Everyone (Popular by default) or Following (Recent by default), optionally one book (?book=).
// A private account's reviews show only to approved followers. Filters live in the URL
// (?who=&sort=&book=&video=1) so a filtered list can be shared and Back returns to it.

import { PenLine, Youtube } from "lucide-react";
import Link from "next/link";
import { Suspense, useState } from "react";
import { buttonClass } from "@/components/button-class";
import { type SaySort, SortToggle } from "@/components/catalog/readers-say";
import { useStableNow } from "@/components/clock";
import { BookFilter, useQueryState } from "@/components/highlights/highlight-lists";
import { HighlightBookPicker } from "@/components/highlights/highlight-ui";
import { useNum, useT } from "@/components/i18n";
import { openAdd } from "@/components/add-sheet";
import { CommunityHeader } from "@/components/social/community-nav";
import { useHearts } from "@/components/social/hearts";
import { ReviewCard } from "@/components/social/log-items";
import { allLogs, getPerson, useReaders } from "@/components/social/readers-store";
import { useSocial } from "@/components/social/social-store";
import { WhoToggle } from "@/components/social/who-toggle";
import { Button, Chip, EmptyState, SkeletonList } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { popularScore } from "@/lib/mock/hearts";

const PAGE = 10;

export default function ReviewsPage() {
  return (
    <Suspense>
      <Reviews />
    </Suspense>
  );
}

function Reviews() {
  const t = useT();
  const num = useNum();
  const q = useQueryState();
  const social = useSocial();
  const readers = useReaders();
  const { count } = useHearts();
  const now = useStableNow();
  const [picker, setPicker] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const who = q.get("who") === "following" ? "following" : "everyone";
  const asked = q.get("sort");
  const sort: SaySort = asked === "popular" || asked === "recent" ? asked : who === "everyone" ? "popular" : "recent";
  const bookId = q.get("book");
  const book = bookId ? getBook(bookId) : undefined;
  const video = q.get("video") === "1";

  const following = (h: string) => social.stateOf(h) === "following";
  const pool = allLogs().filter((l) => l.review && (!getPerson(l.handle)?.private || following(l.handle)) && (who === "everyone" || following(l.handle)));
  const counts = new Map<string, number>();
  for (const l of pool) counts.set(l.bookId, (counts.get(l.bookId) ?? 0) + 1);
  const list = pool
    .filter((l) => (!bookId || l.bookId === bookId) && (!video || l.videoId))
    .sort((a, b) => (sort === "popular" ? popularScore(count("log", b.id), b.created, now) - popularScore(count("log", a.id), a.created, now) : 0) || b.created - a.created);
  const page = list.slice(0, shown);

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

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <WhoToggle
          value={who}
          onChange={(v) => {
            setShown(PAGE);
            q.set({ who: v === "everyone" ? null : v, sort: null });
          }}
        />
        <SortToggle value={sort} onChange={(v) => { setShown(PAGE); q.set({ sort: v }); }} />
        <BookFilter book={book?.title} onOpen={() => setPicker(true)} onClear={() => q.set({ book: null })} />
        <Chip active={video} onClick={() => { setShown(PAGE); q.set({ video: video ? null : "1" }); }}>
          <Youtube size={15} aria-hidden /> {t("Video", "ভিডিও")}
        </Chip>
      </div>

      {!readers.ready || !social.ready ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
          <SkeletonList rows={4} />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={PenLine}
          title={who === "following" ? t("No reviews from people you follow yet", "যাঁদের ফলো করেন, তাঁদের কোনো রিভিউ এখনো নেই") : t("No reviews yet", "এখনো কোনো রিভিউ নেই")}
          action={
            who === "following" ? (
              <Link href="/community?tab=readers" className={buttonClass("secondary", "sm")}>
                {t("Find readers", "পাঠক খুঁজুন")}
              </Link>
            ) : undefined
          }
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {page.map((l) => (
            <li key={l.id}>
              <ReviewCard log={l} who={{ handle: l.handle, name: getPerson(l.handle)?.name ?? l.handle }} ago={l.ago} />
            </li>
          ))}
        </ul>
      )}
      {list.length > shown && (
        <Button variant="outline" className="mx-auto mt-5 flex" onClick={() => setShown((n) => n + PAGE)}>
          {t("Show more", "আরও দেখুন")} · {num(list.length - shown)}
        </Button>
      )}

      <HighlightBookPicker
        open={picker}
        onClose={() => setPicker(false)}
        counts={counts}
        title={t("Reviews of a book", "একটি বইয়ের রিভিউ")}
        onPick={(id) => {
          setShown(PAGE);
          q.set({ book: id });
        }}
      />
    </>
  );
}
