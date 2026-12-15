"use client";

import { Check, Inbox, NotebookPen, UserPlus, UsersRound, X } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { NotFinishedList } from "@/components/library/not-finished-notice";
import { LogRow, ReviewCard } from "@/components/social/log-items";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { Avatar, Button, Chip, EmptyState, IconButton, Rail, SkeletonList, buttonClass } from "@/components/ui";
import type { Highlight } from "@/lib/mock/highlights";
import { useVisibleHighlights } from "@/components/highlights/highlights-store";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { AuthorPostCard, useAuthorPosts } from "@/components/social/author-posts";
import type { AuthorPost } from "@/lib/mock/author-posts";
import { allLogs, getPerson, listAdds, useReaders } from "@/components/social/readers-store";
import { useNow, useStableNow } from "@/components/clock";
import { NotificationList } from "@/components/social/notifications";
import { useTalk } from "@/components/social/talk-store";
import { dayKey, daysBetween } from "@/lib/dates";

// Community › Activity (D-059): what people I follow read, reviewed and highlighted, plus pieces and
// posts from authors I follow. "You" is my own logs; "For you" is requests and notifications.
export type Feed = "friends" | "you" | "incoming";
export const isFeed = (x: string | null | undefined): x is Feed => x === "friends" || x === "you" || x === "incoming";

const daysAgo = (iso: string) => Math.max(0, daysBetween(iso, dayKey()));

type Item =
  | { kind: "log"; key: string; day: number; hours: number; log: ReturnType<typeof allLogs>[number] }
  | { kind: "list"; key: string; day: number; hours: number; handle: string; bookId: string; ago: string }
  | { kind: "highlight"; key: string; day: number; hours: number; h: Highlight }
  | { kind: "post"; key: string; day: number; hours: number; post: AuthorPost };

export function ActivityFeed({ feed, onFeed }: { feed: Feed; onFeed: (f: Feed) => void }) {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const social = useSocial();
  const authors = useAuthorPosts();
  const readers = useReaders();
  // Author posts are sample data; each card carries the Demo label (AuthorPostCard).
  const tab = feed;
  const following = (h: string) => social.follows[h] === "following";
  const clock = useNow(60_000);
  const now = useStableNow(60_000);
  const othersHighlights = useVisibleHighlights().others;
  const since = (ts: number) => {
    if (clock === null) return "";
    const m = Math.floor((clock - ts) / 60000);
    if (m < 1) return t("now", "এখন");
    if (m < 60) return t(`${m}m`, `${num(m)} মিনিট`);
    const h = Math.floor(m / 60);
    return h < 24 ? t(`${h}h`, `${num(h)} ঘণ্টা`) : t(`${Math.floor(h / 24)}d`, `${num(Math.floor(h / 24))} দিন`);
  };

  const dayLabel = (d: number) =>
    d === 0 ? t("Today", "আজ") : d === 1 ? t("Yesterday", "গতকাল") : d < 7 ? `${num(d)} ${t("days ago", "দিন আগে")}` : t("Earlier", "আগে");

  const items: Item[] = [
    ...allLogs()
      .filter((l) => following(l.handle))
      .map((l) => ({ kind: "log" as const, key: l.id, day: daysAgo(l.date), hours: Math.max(0, (now - l.created) / 3_600_000), log: l })),
    ...listAdds()
      .filter((a) => following(a.handle))
      .map((a) => {
        const hours = Math.max(0, (now - a.created) / 3_600_000);
        return { kind: "list" as const, key: `add-${a.handle}-${a.bookId}`, day: Math.floor(hours / 24), hours, ...a };
      }),
    ...othersHighlights
      .filter((h) => following(h.handle) && h.visibility === "public")
      .map((h) => {
        const hours = Math.round((now - h.created) / 3_600_000);
        return { kind: "highlight" as const, key: h.id, day: Math.floor(hours / 24), hours, h };
      }),
    // Posts from authors I follow (D-027).
    ...authors.all
      .filter((p) => authors.following.includes(p.author) && !p.id.startsWith("mine-"))
      .map((post) => {
        const hours = Math.round((now - post.created) / 3_600_000);
        return { kind: "post" as const, key: post.id, day: Math.floor(hours / 24), hours, post };
      }),
  ].sort((a, b) => a.hours - b.hours);
  const days = [...new Set(items.map((i) => Math.min(i.day, 7)))];

  const who = (h: string) => ({ handle: h, name: getPerson(h)?.name ?? h });
  const pending = social.requests.length;
  const talk = useTalk();
  // Signed in: unread notifications (follow requests included); signed out: sample requests.
  const badge = talk.server ? Math.max(talk.unread, pending) : pending;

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

      {!social.ready || !readers.ready ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
          <SkeletonList rows={4} />
        </div>
      ) : tab === "friends" ? (
        items.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title={t("Nothing from friends yet", "বন্ধুদের কিছু নেই")}
            action={
              <Link href="/community?tab=readers" className={buttonClass("secondary", "sm")}>
                <UserPlus size={15} aria-hidden /> {t("Find readers", "পাঠক খুঁজুন")}
              </Link>
            }
          />
        ) : (
          <div className="flex flex-col gap-6">
            {days.map((d) => (
              <section key={d} aria-label={dayLabel(d)}>
                <h2 className="mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">{dayLabel(d)}</h2>
                <ul className="flex flex-col gap-2">
                  {items
                    .filter((i) => Math.min(i.day, 7) === d)
                    .map((i) => (
                      <li key={i.key}>
                        {i.kind === "log" && i.log.review ? (
                          <ReviewCard log={i.log} who={who(i.log.handle)} ago={i.log.ago} />
                        ) : i.kind === "log" ? (
                          <LogRow who={who(i.log.handle)} bookId={i.log.bookId} rating={i.log.rating} kind={i.log.reread ? "reread" : "read"} ago={i.log.ago} />
                        ) : i.kind === "highlight" ? (
                          <HighlightCard h={i.h} compact />
                        ) : i.kind === "post" ? (
                          <AuthorPostCard post={i.post} />
                        ) : (
                          <LogRow who={who(i.handle)} bookId={i.bookId} kind="list" ago={i.ago} />
                        )}
                      </li>
                    ))}
                </ul>
              </section>
            ))}
          </div>
        )
      ) : tab === "you" ? (
        <>
        <NotFinishedList />
        {social.logs.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title={t("No logs yet", "এখনো কোনো লগ নেই")}
            action={
              <Link href="/compose" className={buttonClass("secondary", "sm")}>
                {t("Log a book", "বই লগ করুন")}
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {[...social.logs]
              .sort((a, b) => b.created - a.created)
              .map((l) => (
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
        </>
      ) : (
        <div className="flex flex-col gap-8">
          <section>
            <h2 className="mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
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
            <h2 className="mb-2 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft">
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
      )}
    </>
  );
}
