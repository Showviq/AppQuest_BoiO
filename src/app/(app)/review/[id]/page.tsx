"use client";

// A single log or review (D-018). Reviews can be hearted (not by their author) and, since D-028,
// commented on (two levels); the reviewer can turn comments off from the ⋯ menu.

import { Ellipsis, MessageCircle, MessageCircleOff, MessageSquareText, RotateCcw, Trash2, Youtube } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { type AnyLog, ReviewerLine, SpoilerText, useFindLog, useFormatDate } from "@/components/log/review-card";
import { Comments } from "@/components/social/comments";
import { useReviewThread } from "@/components/social/review-comments";
import { Sheet } from "@/components/sheet";
import { useSocial } from "@/components/social/social-store";
import { HeartButton } from "@/components/social/hearts";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { ReviewVideo } from "@/components/video/review-video";
import { VideoField, useVideoLink } from "@/components/video/video-field";
import { BackButton, Badge, Button, EmptyState, IconButton, SkeletonList } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const num = useNum();
  const fmt = useFormatDate();
  const router = useRouter();
  const toast = useToast();
  const { removeLog } = useSocial();
  const { log, ready } = useFindLog(id);
  const book = log ? getBook(log.bookId) : undefined;
  const thread = useReviewThread(id);
  const [menu, setMenu] = useState(false);
  const [video, setVideo] = useState(false);

  if (!log || !book) {
    return (
      <>
        <BackButton />
        {ready ? (
          <EmptyState
            icon={MessageSquareText}
            title={t("Review not found", "রিভিউ পাওয়া যায়নি")}
            action={
              <Link href="/" className="text-sm font-medium text-forest underline-offset-4 hover:underline">
                {t("Home", "হোম")}
              </Link>
            }
          />
        ) : (
          <SkeletonList rows={3} />
        )}
      </>
    );
  }

  const mine = log.handle === "me";
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";

  return (
    <>
      <BackButton />

      <article className="mt-2">
        <header className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <ReviewerLine log={log} size="md" />
          </div>
          {mine && (
            <>
              <IconButton label={t("Options", "অপশন")} aria-haspopup="dialog" onClick={() => setMenu(true)} className="size-10 text-ink-soft">
                <Ellipsis size={18} aria-hidden />
              </IconButton>
              <Sheet open={menu} onClose={() => setMenu(false)} title={log.review ? t("Review", "রিভিউ") : t("Log", "লগ")}>
                <div className="flex flex-col gap-1">
                  {log.review && (
                    <button
                      type="button"
                      className={item}
                      onClick={() => {
                        thread.setOff(!thread.off);
                        setMenu(false);
                        toast(thread.off ? t("Comments on", "মন্তব্য চালু") : t("Comments off", "মন্তব্য বন্ধ"), "success");
                      }}
                    >
                      {thread.off ? <MessageCircle size={18} aria-hidden /> : <MessageCircleOff size={18} aria-hidden />}
                      {thread.off ? t("Turn on comments", "মন্তব্য চালু করুন") : t("Turn off comments", "মন্তব্য বন্ধ করুন")}
                    </button>
                  )}
                  {log.review && (
                    <button
                      type="button"
                      className={item}
                      onClick={() => {
                        setMenu(false);
                        setVideo(true);
                      }}
                    >
                      <Youtube size={18} aria-hidden />
                      {log.videoId ? t("Change or remove video", "ভিডিও বদলান বা সরান") : t("Add YouTube video", "ইউটিউব ভিডিও দিন")}
                    </button>
                  )}
                  <button
                    type="button"
                    className={`${item} text-danger`}
                    onClick={() => {
                      setMenu(false);
                      removeLog(log.id);
                      toast(t("Deleted", "মুছে ফেলা হয়েছে"));
                      router.push(bookHref(book.id));
                    }}
                  >
                    <Trash2 size={18} aria-hidden /> {t("Delete", "মুছুন")}
                  </button>
                </div>
              </Sheet>
              <Sheet open={video} onClose={() => setVideo(false)} title={t("YouTube video", "ইউটিউব ভিডিও")}>
                {video && <EditVideo log={log} book={book} onDone={() => setVideo(false)} />}
              </Sheet>
            </>
          )}
        </header>

        <Link
          href={bookHref(book.id)}
          className="mt-4 flex items-center gap-4 rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors hover:bg-surface-2"
        >
          <BookCover book={book} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block break-words font-serif text-2xl leading-tight">{book.title}</span>
            <span className="block truncate text-sm text-ink-soft">
              {book.author}
                  {book.year ? <> · {num(book.year)}</> : null}
            </span>
          </span>
        </Link>

        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm text-ink-soft">
          {log.rating ? <Stars value={log.rating} size={18} /> : null}
          {log.date && (
            <span>
              {t("Read", "পড়েছেন")} {fmt(log.date)}
            </span>
          )}
          {log.reread && (
            <Badge>
              <RotateCcw size={12} aria-hidden /> {t("Read before", "আগেও পড়েছেন")}
            </Badge>
          )}
          {log.spoiler && <Badge tone="gold">{t("Spoiler", "স্পয়লার")}</Badge>}
        </div>

        {log.review && (
          <div className="mt-4 text-lg leading-relaxed text-ink">
            <SpoilerText text={log.review} spoiler={log.spoiler}>
              {log.videoId && <ReviewVideo key={log.videoId} id={log.videoId} book={book} className="mt-4" />}
            </SpoilerText>
          </div>
        )}
        {log.review && (
          <div className="mt-4 -ml-2">
            <HeartButton kind="log" id={log.id} own={log.handle === "me"} />
          </div>
        )}
      </article>

      {log.review && (
        <section id="comments" aria-labelledby="rv-comments" className="mt-8 scroll-mt-20 border-t border-line pt-6">
          <h2 id="rv-comments" className="mb-4 font-display text-lg font-semibold tracking-tight">
            {t("Comments", "মন্তব্য")} <span className="text-sm font-normal tabular-nums text-ink-soft">{num(thread.count)}</span>
          </h2>
          <Comments
            initial={thread.comments}
            onAdd={thread.add}
            closed={thread.off ? t("Comments are turned off.", "মন্তব্য বন্ধ আছে।") : undefined}
          />
        </section>
      )}
    </>
  );
}

/** Add, change or take off the video on my own review. */
function EditVideo({ log, book, onDone }: { log: AnyLog; book: Book; onDone: () => void }) {
  const t = useT();
  const toast = useToast();
  const { setLogVideo } = useSocial();
  const video = useVideoLink(log.videoId);
  return (
    <>
      <VideoField video={video} book={book} startOpen />
      <Button
        className="mt-4 w-full"
        disabled={video.bad || video.id === log.videoId}
        onClick={() => {
          setLogVideo(log.id, video.id);
          toast(video.id ? t("Video added", "ভিডিও যোগ হয়েছে") : t("Video removed", "ভিডিও সরানো হয়েছে"), "success");
          onDone();
        }}
      >
        {t("Save", "সংরক্ষণ")}
      </Button>
    </>
  );
}
