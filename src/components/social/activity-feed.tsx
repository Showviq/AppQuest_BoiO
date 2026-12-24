"use client";

import { Check, Inbox, NotebookPen, UserPlus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AutoMore } from "@/components/auto-more";
import { useStableNow } from "@/components/clock";
import { ThreadCard } from "@/components/groups/parts";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { useNum, useT } from "@/components/i18n";
import { useLibrary } from "@/components/library-store";
import { NotFinishedList } from "@/components/library/not-finished-notice";
import { ShelfCover } from "@/components/shelf/shelf-cover";
import { useActivity } from "@/components/social/activity-store";
import { AuthorPostCard } from "@/components/social/author-posts";
import { useAgo } from "@/components/social/community-format";
import { LogRow, ReviewCard } from "@/components/social/log-items";
import { NotificationList } from "@/components/social/notifications";
import { getPerson, nameOf, useReaders } from "@/components/social/readers-store";
import { useSocial } from "@/components/social/social-store";
import { useTalk } from "@/components/social/talk-store";
import { useToast } from "@/components/toast";
import { Avatar, Button, Chip, EmptyState, IconButton, Rail, Skeleton, SkeletonList, buttonClass } from "@/components/ui";
import { ACTIVITY_PAGE, type ActivityItem } from "@/lib/activity";
import { DAY_MS, shortAgo } from "@/lib/dates";
import { getBook } from "@/lib/mock-data";
import type { PublicShelf } from "@/lib/reader-data";
import { isFinish } from "@/lib/reading";

// Community › Activity (D-059, D-093): what people I follow read, reviewed and highlighted, plus pieces and
// posts from authors and channels I follow, in pages that load as I scroll. "You" is my own logs; "For you"
// is requests and notifications. Each view loads only what it shows.
export type Feed = "friends" | "you" | "incoming";
export const isFeed = (x: string | null | undefined): x is Feed => x === "friends" || x === "you" || x === "incoming";

const HEADING = "mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

export function ActivityFeed({ feed, onFeed }: { feed: Feed; onFeed: (f: Feed) => void }) {
  const t = useT();
  const num = useNum();
  const social = useSocial();
  const talk = useTalk();
  const pending = social.requests.length;
  // Signed in: unread notifications (follow requests included); signed out: sample requests.
  const badge = talk.server ? Math.max(talk.unread, pending) : pending;
  const tab = feed;

  return (
    <>
      <Rail as="div" className="mb-5 gap-2" role="group" label={t("Show", "দেখান")}>
        <Chip active={tab === "friends"} onClick={() => onFeed("friends")}>
          {t("Following", "ফলো করছেন")}
        </Chip>
        <Chip active={tab === "you"} onClick={() => onFeed("you")}>
          {t("You", "আপনি")}
        </Chip>
        <Chip active={tab === "incoming"} onClick={() => onFeed("incoming")}>
          {t("For you", "আপনার জন্য")}
          {social.ready && badge > 0 && (
            <span className="grid h-5 min-w-5 place-items-center rounded-full bg-lime px-1 text-2xs font-semibold text-on-lime">
              {num(badge)}
              <span className="sr-only"> {t("new", "নতুন")}</span>
            </span>
          )}
        </Chip>
      </Rail>

      {tab === "friends" ? <Following /> : tab === "you" ? <Yours /> : <ForYou />}
    </>
  );
}

function Following() {
  const t = useT();
  const num = useNum();
  const social = useSocial();
  const now = useStableNow(60_000);
  // Someone I just stopped following leaves at once.
  const from = (h: string) => !social.ready || social.stateOf(h) === "following";
  const { items: all, next, ready, busy, failed, more, retry } = useActivity(social.ready ? Object.keys(social.follows).filter(from).sort().join() : undefined);
  const items = all.filter((i) => (i.kind === "log" ? from(i.log.handle) : i.kind === "want" ? from(i.handle) : i.kind === "highlight" ? from(i.highlight.handle) : i.kind === "shelf" ? from(i.shelf.owner) : true));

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
        icon={UsersRound}
        title={t("Nothing from friends yet", "বন্ধুদের কিছু নেই")}
        action={
          <Link href="/community?tab=readers" className={buttonClass("secondary", "sm")}>
            <UserPlus size={15} aria-hidden /> {t("Find readers", "পাঠক খুঁজুন")}
          </Link>
        }
      />
    );

  const dayLabel = (d: number) =>
    d === 0 ? t("Today", "আজ") : d === 1 ? t("Yesterday", "গতকাল") : d < 7 ? `${num(d)} ${t("days ago", "দিন আগে")}` : t("Earlier", "আগে");
  const days = new Map<number, ActivityItem[]>();
  for (const i of items) {
    // Whole days gone by, as the "1d" on the cards counts them.
    const d = Math.min(7, Math.max(0, Math.floor((now - i.at) / DAY_MS)));
    days.set(d, [...(days.get(d) ?? []), i]);
  }
  return (
    <>
      <div className="flex flex-col gap-6">
        {[...days].map(([d, list]) => (
          <section key={d} aria-label={dayLabel(d)}>
            <h2 className={HEADING}>{dayLabel(d)}</h2>
            <ul className="flex flex-col gap-2">
              {list.map((i) => (
                <li key={i.id}>
                  <Item i={i} now={now} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {next && (
        <AutoMore onMore={more} busy={busy} failed={failed}>
          <SkeletonCards rows={2} className="mt-2" />
        </AutoMore>
      )}
    </>
  );
}

function Item({ i, now }: { i: ActivityItem; now: number }) {
  const since = useAgo();
  const who = (handle: string) => ({ handle, name: nameOf(handle) });
  switch (i.kind) {
    case "log":
      return i.log.review ? (
        <ReviewCard log={i.log} who={who(i.log.handle)} ago={shortAgo(i.at, now)} />
      ) : (
        <LogRow who={who(i.log.handle)} bookId={i.log.bookId} rating={i.log.rating} kind={i.log.reread ? "reread" : "read"} ago={shortAgo(i.at, now)} />
      );
    case "want":
      return <LogRow who={who(i.handle)} bookId={i.bookId} kind="list" ago={shortAgo(i.at, now)} />;
    case "highlight":
      return <HighlightCard h={i.highlight} compact />;
    case "shelf":
      return <ShelfItem shelf={i.shelf} name={nameOf(i.shelf.owner)} ago={since(i.at)} />;
    case "thread":
      return <ThreadCard th={i.thread} known={(id) => (id ? getBook(id) : undefined)} where />;
    case "post":
      return <AuthorPostCard post={i.post} />;
  }
}

/** Placeholder in the shape of the cards, so the page doesn't move when they come. */
function SkeletonCards({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <ul aria-hidden className={`flex flex-col gap-2 ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex gap-3 rounded-2xl border border-line bg-surface p-4">
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2.5 pt-1">
            <Skeleton className="h-3 w-2/5" />
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <Skeleton className="h-[72px] w-12 shrink-0 rounded-md" />
        </li>
      ))}
    </ul>
  );
}

function Yours() {
  const t = useT();
  const since = useAgo();
  const social = useSocial();
  const library = useLibrary();
  const [shown, setShown] = useState(ACTIVITY_PAGE);
  // What others can see of me: reviews, and books finished on a day.
  const mine = library.logs.filter((l) => l.review || (isFinish(l) && l.date)).sort((a, b) => b.created - a.created);
  if (!social.ready) return <SkeletonCards />;
  return (
    <>
      <NotFinishedList />
      {mine.length === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title={t("Nothing from you yet", "আপনার কিছু নেই এখনো")}
          action={
            <Link href="/compose" className={buttonClass("secondary", "sm")}>
              {t("Write a review", "রিভিউ লিখুন")}
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {mine.slice(0, shown).map((l) => (
            <li key={l.id}>
              {l.review ? (
                <ReviewCard log={l} who={null} ago={since(l.created)} />
              ) : (
                <LogRow who={null} bookId={l.bookId} rating={l.rating} kind={l.reread ? "reread" : "read"} ago={since(l.created)} />
              )}
            </li>
          ))}
        </ul>
      )}
      {shown < mine.length && <AutoMore key={shown} onMore={() => setShown(shown + ACTIVITY_PAGE)} />}
    </>
  );
}

function ForYou() {
  const t = useT();
  const since = useAgo();
  const toast = useToast();
  const social = useSocial();
  const talk = useTalk();
  const readers = useReaders();
  const pending = social.requests.length;
  if (!social.ready || (pending > 0 && !readers.ready)) return <SkeletonList rows={4} />;
  return (
    <div className="flex flex-col gap-8">
      <section>
        <h2 className={HEADING}>
          {t("Follow requests", "ফলো অনুরোধ")}
        </h2>
        {pending === 0 ? (
          <EmptyState compact icon={Inbox} title={t("No requests", "কোনো অনুরোধ নেই")} />
        ) : (
          <ul className="divide-y divide-line">
            {social.requests.map((r) => {
              const p = getPerson(r.handle);
              const name = p?.name ?? r.handle;
              return (
                <li key={r.handle} className="flex items-center gap-3 py-2">
                  <Link href={`/u/${r.handle}`} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1 hover:bg-surface-2">
                    <Avatar name={name} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{name}</span>
                      <span className="block truncate text-sm text-ink-soft">
                        @{r.handle} · {since(r.at)}
                      </span>
                    </span>
                  </Link>
                  <Button
                    size="sm"
                    className="shrink-0 px-3.5"
                    onClick={() => {
                      social.accept(r.handle);
                      toast(`${name} ${t("can now follow you", "এখন আপনাকে ফলো করছেন")}`, "success");
                    }}
                  >
                    <Check size={15} aria-hidden /> {t("Accept", "গ্রহণ")}
                  </Button>
                  <IconButton
                    label={`${t("Decline", "বাতিল")} ${name}`}
                    onClick={() => {
                      social.decline(r.handle);
                      toast(t("Request declined", "অনুরোধ বাতিল"));
                    }}
                    className="border border-line text-ink-soft hover:border-line-strong hover:text-ink"
                  >
                    <X size={18} aria-hidden />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h2 className={HEADING}>
          {talk.server ? t("Notifications", "নোটিফিকেশন") : t("Earlier", "আগে")}
        </h2>
        {talk.server ? (
          <NotificationList />
        ) : social.followers.length === 0 ? (
          <EmptyState compact icon={UsersRound} title={t("No followers yet", "এখনো কোনো ফলোয়ার নেই")} />
        ) : (
          <ul className="divide-y divide-line">
            {[...social.followers].reverse().map((h) => {
              const name = getPerson(h)?.name ?? h;
              return (
                <li key={h}>
                  <Link href={`/u/${h}`} className="-mx-2 flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-2">
                    <Avatar name={name} size="sm" />
                    <span className="min-w-0 flex-1 text-body">
                      <b>{name}</b> <span className="text-ink-soft">{t("started following you", "আপনাকে ফলো করা শুরু করেছেন")}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

/** "X made a shelf", with its cover. */
function ShelfItem({ shelf, name, ago }: { shelf: PublicShelf; name: string; ago: string }) {
  const t = useT();
  const num = useNum();
  return (
    <article className="rounded-2xl border border-line bg-surface p-3">
      <p className="mb-2 flex items-center gap-2 text-sm">
        <Link href={`/u/${shelf.owner}`} className="flex min-w-0 items-center gap-2 hover:text-forest">
          <Avatar name={name} size="sm" />
          <b className="truncate">{name}</b>
        </Link>
        <span className="shrink-0 text-ink-soft">
          {t("made new shelves", "শেলফ বানিয়েছেন")} · {ago}
        </span>
      </p>
      <Link href={`/shelf/${shelf.id}`} className="group block rounded-2xl">
        <ShelfCover shelf={shelf} />
        <span className="mt-2 block font-serif text-lg leading-snug underline-offset-4 group-hover:underline">{shelf.name}</span>
        <span className="block text-xs tabular-nums text-ink-soft">
          {num(shelf.bookIds.length)} {t("books", "বই")}
        </span>
      </Link>
    </article>
  );
}
