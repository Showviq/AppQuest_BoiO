"use client";

import { BookmarkPlus, Check, ChevronRight, Coins, Drama, Headphones, MessageSquareText, PenLine, Quote, Star } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { ProgressSheet, RateSheet, ShelfSheet } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { shelfLabels, useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { BookDiscussion } from "@/components/social/book-discussion";
import { BookPosts } from "@/components/social/book-posts";
import { Stars } from "@/components/stars";
import { Accordion, BackButton, Badge, Button, Card, EmptyState, Progress } from "@/components/ui";
import { feed, getBook } from "@/lib/mock-data";

export default function BookPage() {
  const { id } = useParams<{ id: string }>();
  const book = getBook(id);
  const { library } = useLibrary();
  const [sheet, setSheet] = useState<"shelf" | "rate" | "progress" | "tip" | null>(null);
  if (!book) notFound();

  const entry = library[book.id];
  const reviews = feed.filter((f) => f.bookId === book.id && f.text);

  return (
    <>
      <BackButton />

      <div className="flex flex-col items-center text-center">
        <BookCover book={book} size="lg" />
        <h1 className="mt-5 break-words font-serif text-3xl leading-tight">{book.title}</h1>
        <p className="text-ink-soft">{book.titleAlt}</p>
        <p className="mt-1 font-medium">{book.author}</p>
        <div className="mt-2 flex items-center gap-2 text-sm">
          <Stars value={book.rating} />
          <span className="font-semibold tabular-nums">{book.rating.toFixed(1)}</span>
          <span className="text-ink-soft">({book.ratings.toLocaleString()})</span>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <Button onClick={() => setSheet("shelf")}>
          {entry ? <Check size={18} aria-hidden /> : <BookmarkPlus size={18} aria-hidden />}
          <span className="truncate">{entry ? shelfLabels[entry.shelf] : "Add to shelf"}</span>
        </Button>
        <Button
          variant="outline"
          onClick={() => setSheet("rate")}
          aria-label={entry?.rating ? `Your rating ${entry.rating}, change` : "Rate"}
        >
          <Star size={18} aria-hidden className={entry?.rating ? "fill-current text-gold" : ""} />
          {entry?.rating ? `${entry.rating}` : "Rate"}
        </Button>
      </div>
      {entry?.shelf === "reading" && (
        <button
          onClick={() => setSheet("progress")}
          className="card-hover mt-3 flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left shadow-xs"
        >
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-medium">
                Page {entry.page} <span className="text-ink-soft">/ {book.pages}</span>
              </span>
              <span className="font-medium text-forest">Update</span>
            </span>
            <Progress value={(entry.page / book.pages) * 100} className="mt-2" />
          </span>
          <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
        </button>
      )}

      <ul className="mt-6 grid grid-cols-4 gap-2 text-center text-xs">
        {[
          { href: `/review/${book.id}`, label: "Review", icon: PenLine },
          { href: `/quote?book=${book.id}`, label: "Quote card", icon: Quote },
          { href: `/audio/${book.id}`, label: "Listen", icon: Headphones },
          { href: "/characters", label: "Characters", icon: Drama },
        ].map(({ href, label, icon: Icon }) => (
          <li key={label}>
            <Link
              href={href}
              className="group flex flex-col items-center gap-1 rounded-2xl py-2 transition-colors hover:bg-surface-2"
            >
              <span className="grid size-11 place-items-center rounded-full border border-line bg-surface text-forest shadow-xs transition-colors group-hover:border-line-strong">
                <Icon size={18} aria-hidden />
              </span>
              {label}
            </Link>
          </li>
        ))}
      </ul>

      <Card className="mt-6 px-4">
        <Accordion title="About" defaultOpen>
          <p className="font-serif text-ink">{book.blurb}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {[...book.genres, ...book.moods].map((g) => (
              <Badge key={g} className="font-medium">
                {g}
              </Badge>
            ))}
          </div>
        </Accordion>
        <Accordion title="Details">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt>Published</dt>
            <dd className="text-ink">{book.year}</dd>
            <dt>Pages</dt>
            <dd className="text-ink">{book.pages}</dd>
            <dt>Language</dt>
            <dd className="text-ink">{book.lang === "bn" ? "Bangla" : "English"}</dd>
          </dl>
        </Accordion>
        <Accordion title="Reviews" meta={reviews.length || undefined}>
          {reviews.length === 0 ? (
            <EmptyState
              compact
              icon={MessageSquareText}
              title="No reviews yet"
              action={
                <Button size="sm" variant="secondary" onClick={() => setSheet("rate")}>
                  <PenLine size={16} aria-hidden /> Write the first
                </Button>
              }
            />
          ) : (
            <ul className="flex flex-col gap-3">
              {reviews.map((r) => (
                <li key={r.id}>
                  <p className="flex flex-wrap items-center gap-2">
                    <b className="text-ink">{r.user}</b> {r.rating && <Stars value={r.rating} size={12} />}
                    {r.spoiler && <Badge tone="gold">Spoiler</Badge>}
                  </p>
                  <p
                    tabIndex={r.spoiler ? 0 : undefined}
                    className={r.spoiler ? "rounded-md blur-sm transition-[filter] hover:blur-none focus:blur-none" : ""}
                  >
                    {r.text}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </Accordion>
        <Accordion title="Author">
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-ink">{book.authorAlt}</span>
            <Button variant="outline" size="sm" onClick={() => setSheet("tip")}>
              <Coins size={16} aria-hidden /> Tip
            </Button>
          </div>
        </Accordion>
      </Card>

      <BookDiscussion />

      <BookPosts bookId={book.id} />

      <ShelfSheet book={book} open={sheet === "shelf"} onClose={() => setSheet(null)} />
      {sheet === "rate" && <RateSheet book={book} open onClose={() => setSheet(null)} />}
      {sheet === "progress" && <ProgressSheet book={book} open onClose={() => setSheet(null)} />}

      <Sheet open={sheet === "tip"} onClose={() => setSheet(null)} title="Tip the author">
        <div className="grid grid-cols-3 gap-3">
          {[2, 5, 10].map((a) => (
            <button
              key={a}
              disabled
              className="h-14 cursor-not-allowed rounded-2xl border border-dashed border-line-strong/60 text-lg font-semibold text-ink-soft"
            >
              ৳{a}
            </button>
          ))}
        </div>
        <p className="mt-4 flex items-center justify-center gap-2 text-sm text-ink-soft">
          Mobile balance <Badge tone="gold">Soon</Badge>
        </p>
      </Sheet>
    </>
  );
}
