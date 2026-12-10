"use client";

// A single log or review (D-018). Reviews can be hearted (not by their author).

import { MessageSquareText, RotateCcw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { SpoilerText, nameOf, useFindLog, useFormatDate } from "@/components/log/review-card";
import { useSocial } from "@/components/social/social-store";
import { HeartButton } from "@/components/social/hearts";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, SkeletonList } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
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
  const name = mine ? t("You", "আপনি") : nameOf(log.handle);

  return (
    <>
      <BackButton />

      <article className="mt-2">
        <header className="flex items-center gap-3">
          <Link href={`/u/${log.handle}`} aria-label={name} className="shrink-0 rounded-full">
            <Avatar name={name} size="sm" />
          </Link>
          <p className="min-w-0 flex-1 text-sm text-ink-soft">
            {log.review ? t("Review by", "রিভিউ করেছেন") : t("Logged by", "লগ করেছেন")}{" "}
            <Link href={`/u/${log.handle}`} className="font-semibold text-ink hover:underline">
              {name}
            </Link>
          </p>
          {mine && (
            <Button
              variant="ghost"
              size="sm"
              className="text-ink-soft hover:text-danger"
              onClick={() => {
                removeLog(log.id);
                toast(t("Deleted", "মুছে ফেলা হয়েছে"));
                router.push(bookHref(book.id));
              }}
            >
              <Trash2 size={15} aria-hidden /> {t("Delete", "মুছুন")}
            </Button>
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
            <SpoilerText text={log.review} spoiler={log.spoiler} />
          </div>
        )}
        {log.review && (
          <div className="mt-4 -ml-2">
            <HeartButton kind="log" id={log.id} own={log.handle === "me"} />
          </div>
        )}
      </article>
    </>
  );
}
