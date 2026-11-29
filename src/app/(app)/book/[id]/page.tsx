"use client";

import { Drama, Headphones, MessageSquareText, PenLine, Quote } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookActions } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { isReading, useLibrary } from "@/components/library-store";
import { useNum, useT } from "@/components/i18n";
import { Lotus } from "@/components/kantha/motifs";
import { LogSheet } from "@/components/log/log-sheet";
import { type AnyLog, ReviewCard, nameOf } from "@/components/log/review-card";
import { useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { Accordion, Avatar, BackButton, Badge, Button, Card, EmptyState } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { friendLogs, reviewsFor } from "@/lib/mock/logs";
import { publishers } from "@/lib/mock/market";
import { useTerm } from "@/lib/i18n-terms";
import { authorSlugFor } from "@/lib/search";

/** Mock half-star distribution (0.5 … 5) shaped around the average. */
function histogram(avg: number) {
  const w = Array.from({ length: 10 }, (_, i) => Math.exp(-(((i + 1) / 2 - avg) ** 2) / 0.9));
  const max = Math.max(...w);
  return w.map((x) => Math.max(4, Math.round((x / max) * 100)));
}

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

function Heading({ id, children, meta }: { id: string; children: React.ReactNode; meta?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 id={id} className="font-display text-lg font-semibold tracking-tight">
        {children}
      </h2>
      {meta && <span className="text-sm text-ink-soft">{meta}</span>}
    </div>
  );
}

export default function BookPage() {
  const { id } = useParams<{ id: string }>();
  const book = getBook(id);
  const t = useT();
  const num = useNum();
  const term = useTerm();
  const { follows, logs } = useSocial();
  const { library } = useLibrary();
  const [logOpen, setLogOpen] = useState(false);
  if (!book) notFound();

  const authorHref = `/author/${authorSlugFor(book)}`;
  const publisher = publishers.find((p) => p.sections.some((s) => s.bookIds.includes(book.id)));

  const friends = [
    ...new Map(
      friendLogs.filter((l) => l.bookId === book.id && follows[l.handle] === "following").map((l) => [l.handle, l])
    ).values(),
  ];
  const mine: AnyLog[] = logs.filter((l) => l.bookId === book.id && l.review).map((l) => ({ ...l, handle: "me" }));
  const reviews: AnyLog[] = [...mine, ...reviewsFor(book.id)];
  const hist = histogram(book.rating);
  const readingNow = book.readingNow + (isReading(library[book.id]) ? 1 : 0);

  return (
    <>
      <BackButton />

      <header className="relative overflow-hidden pb-2">
        <Lotus className="pointer-events-none absolute -right-16 -top-12 size-64 text-marigold opacity-15" />
        <div className="relative flex items-end gap-4">
          <BookCover book={book} size="md" />
          <div className="min-w-0 flex-1 pb-1">
            <h1 className="break-words font-serif text-3xl leading-tight">{book.title}</h1>
            {book.titleAlt !== book.title && <p className="text-sm text-ink-soft">{book.titleAlt}</p>}
            <Link href={authorHref} className="mt-1 inline-block font-medium text-forest underline-offset-4 hover:underline">
              {book.author}
            </Link>
            <p className="mt-1 text-sm text-ink-soft">
              {num(book.year)} · {num(book.pages)} {t("pages", "পৃষ্ঠা")}
              {book.genres[0] ? ` · ${term(book.genres[0])}` : ""}
            </p>
            {publisher && (
              <Link
                href={`/publisher/${publisher.id}`}
                className="mt-0.5 inline-block text-sm text-ink-soft underline-offset-4 hover:text-ink hover:underline"
              >
                {publisher.name}
              </Link>
            )}
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-ink">
              <span className="size-2 rounded-full bg-lime ring-2 ring-forest/30" aria-hidden />
              {t(`${num(readingNow.toLocaleString("en-US"))} reading now`, `${num(readingNow)} জন এখন পড়ছেন`)}
            </p>
          </div>
        </div>
      </header>

      <div className="mt-4">
        <BookActions book={book} />
      </div>

      <section aria-labelledby="b-rat" className="mt-8">
        <Heading id="b-rat" meta={`${num(compact(book.ratings))} ${t("readers", "পাঠক")}`}>
          {t("Ratings", "রেটিং")}
        </Heading>
        <div className="flex items-end gap-3">
          <span className="pb-0.5 text-gold" aria-hidden>
            ★
          </span>
          <div
            role="img"
            aria-label={t(`Average ${book.rating.toFixed(1)} out of 5`, `গড় ${num(book.rating.toFixed(1))} / ৫`)}
            className="flex h-14 flex-1 items-end gap-1"
          >
            {hist.map((h, i) => (
              <span key={i} className="flex-1 rounded-t-sm bg-gold/70" style={{ height: `${h}%` }} />
            ))}
          </div>
          <div className="flex flex-col items-end">
            <span className="font-display text-2xl font-semibold tabular-nums">{num(book.rating.toFixed(1))}</span>
            <Stars value={book.rating} size={11} />
          </div>
        </div>
      </section>

      <Card className="mt-6 px-4">
        <Accordion title={t("About the book", "বই সম্পর্কে")}>
          <p className="font-serif text-ink">{book.blurb}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[...book.genres, ...book.moods].map((g) => (
              <Badge key={g} className="font-medium">
                {term(g)}
              </Badge>
            ))}
          </div>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt>{t("Language", "ভাষা")}</dt>
            <dd className="text-ink">{book.lang === "bn" ? t("Bangla", "বাংলা") : t("English", "ইংরেজি")}</dd>
            <dt>{t("Author", "লেখক")}</dt>
            <dd className="text-ink">{book.authorAlt}</dd>
          </dl>
          <ul className="mt-3 flex flex-wrap gap-2">
            {[
              { href: `/quote?book=${book.id}`, label: t("Quote card", "উক্তি কার্ড"), icon: Quote },
              { href: `/audio/${book.id}`, label: t("Listen", "শুনুন"), icon: Headphones },
              { href: "/characters", label: t("Characters", "চরিত্র"), icon: Drama },
            ].map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line px-3 text-sm text-ink transition-colors hover:bg-surface-2"
                >
                  <Icon size={15} className="text-forest" aria-hidden /> {label}
                </Link>
              </li>
            ))}
          </ul>
        </Accordion>
      </Card>

      {friends.length > 0 && (
        <section aria-labelledby="b-fr" className="mt-8">
          <Heading id="b-fr">{t("Friends who read it", "বন্ধুরা যারা পড়েছেন")}</Heading>
          <ul className="flex flex-wrap gap-4">
            {friends.map((f) => (
              <li key={f.handle}>
                <Link
                  href={f.review ? `/review/${f.id}` : `/u/${f.handle}`}
                  className="flex min-w-14 flex-col items-center gap-1 rounded-xl p-1 text-xs hover:bg-surface-2"
                >
                  <Avatar name={nameOf(f.handle)} size="md" />
                  <span className="max-w-16 truncate text-ink">{nameOf(f.handle)}</span>
                  {f.rating ? <Stars value={f.rating} size={10} /> : null}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="b-rev" className="mt-8">
        <Heading id="b-rev" meta={reviews.length ? num(reviews.length) : undefined}>
          {t("Popular reviews", "জনপ্রিয় রিভিউ")}
        </Heading>
        {reviews.length === 0 ? (
          <EmptyState
            compact
            icon={MessageSquareText}
            title={t("No reviews yet", "এখনো রিভিউ নেই")}
            action={
              <Button size="sm" variant="secondary" onClick={() => setLogOpen(true)}>
                <PenLine size={16} aria-hidden /> {t("Write the first", "প্রথম রিভিউ লিখুন")}
              </Button>
            }
          />
        ) : (
          <div className="divide-y divide-line">
            {reviews.map((r) => (
              <ReviewCard key={r.id} log={r} />
            ))}
          </div>
        )}
      </section>

      <LogSheet open={logOpen} onClose={() => setLogOpen(false)} bookId={book.id} />
    </>
  );
}
