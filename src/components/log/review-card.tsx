"use client";

// Review display pieces shared by the book page and /review/[id] (D-018).
// Hearts show popularity (never on your own). Spoiler reviews stay hidden until the reader taps.

import { EyeOff, MessageCircle, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { useSocial } from "@/components/social/social-store";
import { FollowButton } from "@/components/social/follow-button";
import { useReviewCommentCount } from "@/components/social/review-comments";
import { useMyAvatar } from "@/components/me-store";
import { HeartButton } from "@/components/social/hearts";
import { Stars } from "@/components/stars";
import { Avatar, Badge } from "@/components/ui";
import { ReviewVideo, VideoMark } from "@/components/video/review-video";
import { getBook } from "@/lib/mock-data";
import { findLog, getPerson, logsBy, useReaders } from "@/components/social/readers-store";
import { fmtDate, groupNum } from "@/lib/dates";

/** A log or review from anyone. My own logs use handle "me". */
export type AnyLog = {
  id: string;
  handle: string;
  bookId: string;
  rating?: number;
  review?: string;
  spoiler?: boolean;
  videoId?: string;
  reread?: boolean;
  date: string; // ISO date, "" when no finish date
  ago?: string;
};

export const nameOf = (handle: string) => getPerson(handle)?.name ?? handle;

/** Find any log/review by id: mine, then other readers' (as I may see them). */
export function useFindLog(id: string): { log?: AnyLog; ready: boolean } {
  const { logs, ready } = useSocial();
  const readers = useReaders();
  const mine = logs.find((l) => l.id === id);
  if (mine) return { log: { ...mine, handle: "me" }, ready: true };
  const other = findLog(id);
  return { log: other, ready: ready && readers.ready };
}

/** "29 Nov 2026" / "২৯ নভে ২০২৬". Same on server and browser (src/lib/dates.ts). */
export function useFormatDate() {
  const { lang } = useLang();
  return (iso: string) => (iso ? fmtDate(iso, lang) : "");
}

const agoUnits: Record<string, [string, string]> = { m: ["m", "মিনিট"], h: ["h", "ঘণ্টা"], d: ["d", "দিন"], w: ["w", "সপ্তাহ"], mo: ["mo", "মাস"], y: ["y", "বছর"] };

/** Mock relative times ("2h", "3mo") → "২ ঘণ্টা", "৩ মাস" in Bangla. */
export function useAgo() {
  const t = useT();
  const num = useNum();
  return (ago?: string) => {
    const m = ago?.match(/^(\d+)(mo|m|h|d|w|y)$/);
    if (!m) return ago ?? "";
    const [en, bn] = agoUnits[m[2]];
    return t(`${m[1]}${en}`, `${num(m[1])} ${bn}`);
  };
}

/** Review text, blurred behind a tap when it has spoilers. `children` (its video) appear with the text. */
export function SpoilerText({ text, spoiler, className = "", children }: { text: string; spoiler?: boolean; className?: string; children?: React.ReactNode }) {
  const t = useT();
  const [shown, setShown] = useState(!spoiler);
  if (shown)
    return (
      <>
        <p className={`whitespace-pre-line break-words ${className}`}>{text}</p>
        {children}
      </>
    );
  return (
    <button
      type="button"
      onClick={() => setShown(true)}
      className="group relative block min-h-11 w-full overflow-hidden rounded-xl text-left"
    >
      <span className={`block select-none blur-md ${className}`} aria-hidden>
        {text}
      </span>
      <span className="absolute inset-0 grid place-items-center bg-surface-2/60 text-sm font-medium transition-colors group-hover:bg-surface-2/40">
        <span className="flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-ink shadow-sm">
          <EyeOff size={15} aria-hidden /> {t("Spoiler · tap to show", "স্পয়লার · দেখতে ট্যাপ করুন")}
        </span>
      </span>
    </button>
  );
}

/** A reader's review and follower counts (stored counters for readers I may see). */
function useReaderCounts(handle: string) {
  const { logs, followers } = useSocial();
  useReaders();
  if (handle === "me") return { reviews: logs.filter((l) => l.review).length, followers: followers.length };
  const p = getPerson(handle);
  return {
    reviews: p?.stats.reviews ?? logsBy(handle).filter((r) => r.review).length,
    followers: p?.followers.length ?? 0,
  };
}

/**
 * Who wrote a review (D-028): avatar, name, "N reviews · N followers", the review date and a
 * compact Follow / Following (not on your own reviews).
 */
export function ReviewerLine({ log, size = "sm" }: { log: AnyLog; size?: "sm" | "md" }) {
  const t = useT();
  const num = useNum();
  const ago = useAgo();
  const fmt = useFormatDate();
  const myAvatar = useMyAvatar();
  const mine = log.handle === "me";
  const name = mine ? t("You", "আপনি") : nameOf(log.handle);
  const c = useReaderCounts(log.handle);
  const href = mine ? "/profile" : `/u/${log.handle}`;
  const when = log.date ? fmt(log.date) : ago(log.ago);
  return (
    <div className="flex items-center gap-3">
      <Link href={href} aria-label={name} className="shrink-0 rounded-full">
        <Avatar name={name} size={size} src={mine ? myAvatar : undefined} />
      </Link>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="flex min-w-0 items-baseline gap-1.5 text-sm">
          <Link href={href} className="truncate font-semibold text-ink hover:underline">
            {name}
          </Link>
          {!mine && getPerson(log.handle)?.demo && <span className="shrink-0 text-xs text-ink-soft">· {t("Demo", "ডেমো")}</span>}
          {when && <span className="shrink-0 text-xs text-ink-soft">· {when}</span>}
        </p>
        <p className="truncate text-xs text-ink-soft">
          {t(
            `${num(groupNum(c.reviews))} ${c.reviews === 1 ? "review" : "reviews"} · ${num(groupNum(c.followers))} followers`,
            `${num(groupNum(c.reviews))} রিভিউ · ${num(groupNum(c.followers))} ফলোয়ার`,
          )}
        </p>
      </div>
      {!mine && <FollowButton handle={log.handle} size="xs" />}
    </div>
  );
}

/** Comment count on a review card, linking to the thread. Hidden when off and empty. */
export function CommentCount({ id }: { id: string }) {
  const t = useT();
  const num = useNum();
  const { count, off } = useReviewCommentCount(id);
  if (off && count === 0) return null;
  return (
    <Link
      href={`/review/${id}#comments`}
      aria-label={t(`${count} comments`, `${num(count)}টি মন্তব্য`)}
      className="inline-flex min-h-8 items-center gap-1 rounded-full px-2 text-xs font-medium text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
    >
      <MessageCircle size={15} aria-hidden /> <span className="tabular-nums">{num(count)}</span>
    </Link>
  );
}

/** Compact review row for lists (book page, profile…). Links to the full review. */
export function ReviewCard({ log }: { log: AnyLog }) {
  const t = useT();
  const book = log.videoId ? getBook(log.bookId) : undefined;
  const video = log.videoId && book ? <ReviewVideo id={log.videoId} book={book} className="mt-2 max-w-sm" /> : null;
  return (
    <article className="py-3">
      <ReviewerLine log={log} />
      <div className="mt-2 pl-12">
        {(log.rating || log.reread || log.spoiler || log.videoId) && (
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            {log.rating ? <Stars value={log.rating} size={12} /> : null}
            {log.reread && <RotateCcw size={13} className="text-ink-soft" aria-label={t("Read before", "আগেও পড়েছেন")} />}
            {log.spoiler && <Badge tone="gold">{t("Spoiler", "স্পয়লার")}</Badge>}
            {log.videoId && <VideoMark />}
          </p>
        )}
        {log.review && (
          <div className="mt-1 text-ink">
            {log.spoiler ? (
              <SpoilerText text={log.review} spoiler className="line-clamp-4">
                {video}
              </SpoilerText>
            ) : (
              <>
                <Link href={`/review/${log.id}`} className="block rounded-md hover:text-ink-soft">
                  <span className="line-clamp-4 whitespace-pre-line break-words">{log.review}</span>
                </Link>
                {video}
              </>
            )}
          </div>
        )}
        <div className="-ml-2 mt-1 flex items-center gap-1">
          <Link
            href={`/review/${log.id}`}
            className="inline-flex min-h-8 items-center rounded-full px-2 text-xs font-medium text-forest underline-offset-4 hover:underline"
          >
            {t("Open review", "পুরো রিভিউ")}
          </Link>
          {log.review && <CommentCount id={log.id} />}
          {log.review && <HeartButton kind="log" id={log.id} own={log.handle === "me"} className="ml-auto" />}
        </div>
      </div>
    </article>
  );
}
