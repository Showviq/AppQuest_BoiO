"use client";

// Activity building blocks (D-018): a feed review card (with book title and
// cover) and a one-line log row. For compact rows without the book, see
// ReviewCard in components/log/review-card.tsx.
// Hearts on reviews (not on plain logs). Book titles and review text are never translated.

import { RotateCcw } from "lucide-react";
import Link from "@/components/link";
import { BookCover } from "@/components/book-cover";
import { useT } from "@/components/i18n";
import { CommentCount, SpoilerText, useAgo } from "@/components/log/review-card";
import { ReadingMark } from "@/components/log/reading-mark";
import { HeartButton } from "@/components/social/hearts";
import { whoIs } from "@/components/social/readers-store";
import { Stars } from "@/components/stars";
import { Avatar } from "@/components/ui";
import { ReviewVideo, VideoMark } from "@/components/video/review-video";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export type LogLike = {
  id: string;
  bookId: string;
  rating?: number;
  review?: string;
  spoiler?: boolean;
  videoId?: string;
  reread?: boolean;
  state?: "reading" | "stopped";
  stoppedPage?: number;
  earlier?: boolean;
};

type Who = { handle: string; name: string } | null; // null = me

function WhoLink({ who, you }: { who: Who; you: string }) {
  const t = useT();
  if (!who) return <b>{you}</b>;
  return (
    <>
      <Link href={`/u/${who.handle}`} className="font-semibold underline-offset-4 hover:underline">
        {who.name}
      </Link>
      {whoIs(who.handle)?.demo && <span className="text-xs"> ({t("Demo", "ডেমো")})</span>}
    </>
  );
}

/** Review: avatar, "X reviewed", title + stars, text with spoiler gate, cover. Links to /review/<id> unless `href` is given. */
export function ReviewCard({ log, who, ago, href }: { log: LogLike; who: Who; ago: string; href?: string }) {
  const fmtAgo = useAgo();
  const t = useT();
  const book = getBook(log.bookId);
  if (!book) return null;
  const you = t("You", "আপনি");
  const to = href ?? `/review/${log.id}`;
  const video = log.videoId ? <ReviewVideo id={log.videoId} book={book} className="mt-2 max-w-sm" /> : null;

  return (
    <article className="flex gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
      {who ? (
        <Link href={`/u/${who.handle}`} aria-label={who.name} className="h-fit shrink-0 rounded-full">
          <Avatar name={who.name} size="sm" />
        </Link>
      ) : (
        <Avatar name={you} size="sm" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm text-ink-soft">
          <WhoLink who={who} you={you} /> {t("reviewed", "রিভিউ করেছেন")}
          {log.reread && (
            <span className="ml-1 inline-flex translate-y-0.5" title={t("Read before", "আগেও পড়েছেন")}>
              <RotateCcw size={13} aria-hidden />
              <span className="sr-only">{t("Read before", "আগেও পড়েছেন")}</span>
            </span>
          )}
          <span> · {fmtAgo(ago)}</span>
        </p>
        <Link href={to} className="mt-0.5 block underline-offset-4 hover:underline">
          <span className="font-serif text-lg leading-snug">{book.title}</span>
        </Link>
        {(log.rating || log.videoId || log.state || log.earlier) && (
          <span className="flex flex-wrap items-center gap-x-2">
            {log.rating ? <Stars value={log.rating} /> : null}
            <ReadingMark log={log} />
            {log.videoId && <VideoMark />}
          </span>
        )}
        {log.review &&
          (log.spoiler ? (
            <div className="mt-2">
              <SpoilerText text={log.review} spoiler className="line-clamp-3 text-body leading-relaxed">
                {video}
              </SpoilerText>
            </div>
          ) : (
            <>
              <Link href={to} className="mt-1 block">
                <p className="line-clamp-3 break-words text-body leading-relaxed">{log.review}</p>
              </Link>
              {video}
            </>
          ))}
        {log.review && (
          <div className="-ml-2 mt-1 flex items-center gap-1">
            <HeartButton kind="log" id={log.id} own={!who} />
            <CommentCount id={log.id} />
          </div>
        )}
      </div>
      <Link href={bookHref(book.id)} className="h-fit shrink-0 rounded-md" tabIndex={-1} aria-hidden>
        <BookCover book={book} size="sm" />
      </Link>
    </article>
  );
}

/** One line: "X read <book> ★★★★" or "X added <book> to reading list". */
export function LogRow({
  who,
  bookId,
  rating,
  kind = "read",
  ago,
  href,
}: {
  who: Who;
  bookId: string;
  rating?: number;
  kind?: "read" | "reread" | "list";
  ago: string;
  href?: string;
}) {
  const fmtAgo = useAgo();
  const t = useT();
  const book = getBook(bookId);
  if (!book) return null;
  const you = t("You", "আপনি");
  const title = (
    <Link href={href ?? bookHref(book.id)} className="font-serif underline-offset-4 hover:text-forest hover:underline">
      {book.title}
    </Link>
  );

  return (
    <div className="flex min-h-14 items-center gap-3 py-2">
      {who ? (
        <Link href={`/u/${who.handle}`} aria-label={who.name} className="shrink-0 rounded-full">
          <Avatar name={who.name} size="sm" />
        </Link>
      ) : (
        <Avatar name={you} size="sm" />
      )}
      <p className="min-w-0 flex-1 break-words text-body">
        <WhoLink who={who} you={you} />{" "}
        {kind === "list" ? (
          <>
            <span className="text-ink-soft">{t("added", "যোগ করেছেন")}</span> {title}{" "}
            <span className="text-ink-soft">{t("to reading list", "পড়ার তালিকায়")}</span>
          </>
        ) : (
          <>
            <span className="text-ink-soft">{kind === "reread" ? t("re-read", "আবার পড়েছেন") : t("read", "পড়েছেন")}</span> {title}
            {rating ? (
              <span className="ml-1.5 inline-flex translate-y-0.5">
                <Stars value={rating} size={13} />
              </span>
            ) : null}
          </>
        )}
      </p>
      <span className="shrink-0 text-xs text-ink-soft">{fmtAgo(ago)}</span>
    </div>
  );
}
