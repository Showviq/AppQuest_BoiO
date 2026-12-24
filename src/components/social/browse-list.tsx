"use client";

// Community › Reviews and Highlights (D-094): what the two pages share. Filters live in the address, the list
// comes from /api/browse in pages that load as I scroll.

import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AutoMore, SkeletonCards } from "@/components/auto-more";
import { ensureBooks } from "@/components/book-loader";
import { buttonClass } from "@/components/button-class";
import { type SaySort, SortToggle } from "@/components/catalog/readers-say";
import { BookFilter, useQueryState } from "@/components/highlights/highlight-lists";
import { HighlightBookPicker } from "@/components/highlights/highlight-ui";
import { useT } from "@/components/i18n";
import { usePaged } from "@/components/social/paged-store";
import { useSocial } from "@/components/social/social-store";
import { useRead } from "@/components/social/use-read";
import { type Who, WhoToggle } from "@/components/social/who-toggle";
import { EmptyState } from "@/components/ui";
import type { ActivityItem, Browse, BrowseBooks } from "@/lib/activity";
import { getBook, rememberBooks } from "@/lib/mock-data";

/** The filters in the address, and the list they ask for. `whoKey`: "who", or "tab" on the Highlights page (old links). */
export function useBrowse(kind: Browse["kind"], whoKey: "who" | "tab") {
  const q = useQueryState();
  const social = useSocial();
  const who: Who = q.get(whoKey) === "following" ? "following" : "everyone";
  const asked = q.get("sort");
  const sort: SaySort = asked === "popular" || asked === "recent" ? asked : who === "everyone" ? "popular" : "recent";
  const book = q.get("book");
  const video = kind === "reviews" && q.get("video") === "1";
  const whose = `kind=${kind}&who=${who}${video ? "&video=1" : ""}`;
  const isFollowed = (h: string) => social.stateOf(h) === "following";
  const list = usePaged(
    `/api/browse?${whose}&sort=${sort}${book ? `&book=${encodeURIComponent(book)}` : ""}`,
    who === "following" && social.ready ? Object.keys(social.follows).filter(isFollowed).sort().join() : undefined,
  );
  // Someone I just stopped following leaves at once.
  const mayShow = (handle: string) => who === "everyone" || !social.ready || isFollowed(handle);
  return { q, who, whoKey, sort, book, video, whose, list, mayShow };
}
type Browsing = ReturnType<typeof useBrowse>;

export function BrowseFilters({ b, pickTitle, children }: { b: Browsing; pickTitle: string; children?: React.ReactNode }) {
  const { q } = b;
  const [picker, setPicker] = useState(false);
  const [, redraw] = useState(0);
  // The books are asked for when the filter opens, not with the page.
  const { data } = useRead<BrowseBooks>(picker ? `/api/browse/books?${b.whose}` : null);
  useEffect(() => {
    if (!data) return;
    rememberBooks(data.books);
    redraw((x) => x + 1);
  }, [data]);
  // A shared link names a book this device may not know, and an empty list doesn't bring it.
  useEffect(() => {
    if (b.book) void ensureBooks([b.book]).then((added) => added && redraw((x) => x + 1));
  }, [b.book]);
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <WhoToggle value={b.who} onChange={(v) => q.set({ [b.whoKey]: v === "everyone" ? null : v, sort: null })} />
      <SortToggle value={b.sort} onChange={(v) => q.set({ sort: v })} />
      <BookFilter book={b.book ? (getBook(b.book)?.title ?? "…") : undefined} onOpen={() => setPicker(true)} onClear={() => q.set({ book: null })} />
      {children}
      <HighlightBookPicker open={picker} onClose={() => setPicker(false)} counts={data ? new Map(data.counts) : null} title={pickTitle} onPick={(id) => q.set({ book: id })} />
    </div>
  );
}

/** The list itself: placeholder, empty, cards, and more on scroll. `items` = b.list.items as the page shows them. */
export function BrowseList({ b, items, card, icon, empty }: { b: Browsing; items: ActivityItem[]; card: (i: ActivityItem) => React.ReactNode; icon: LucideIcon; empty: [everyone: string, following: string] }) {
  const t = useT();
  const { ready, failed, busy, next, more, retry } = b.list;
  if (!ready && failed) return <AutoMore onMore={retry} failed />;
  if (!ready)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <SkeletonCards />
      </div>
    );
  if (!items.length && !next)
    return (
      <EmptyState
        icon={icon}
        title={empty[b.who === "following" ? 1 : 0]}
        action={
          b.who === "following" ? (
            <Link href="/community?tab=readers" className={buttonClass("secondary", "sm")}>
              {t("Find readers", "পাঠক খুঁজুন")}
            </Link>
          ) : undefined
        }
      />
    );
  return (
    <>
      <ul className="flex flex-col gap-3">
        {items.map((i) => (
          <li key={i.id}>{card(i)}</li>
        ))}
      </ul>
      {next && (
        <AutoMore onMore={more} busy={busy} failed={failed}>
          <SkeletonCards rows={2} className="mt-3" />
        </AutoMore>
      )}
    </>
  );
}
