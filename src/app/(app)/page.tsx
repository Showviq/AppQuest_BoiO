"use client";

import { AlignLeft, Bell, BookmarkCheck, BookmarkPlus, ChevronRight, MapPin, Search } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { useState } from "react";
import { ProgressSheet } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { BOOK_OF_THE_WEEK, MELA_LIVE, MELA_NEW_TITLES, melaBooks, newReleases, pickedFor, popularThisWeek } from "@/components/home/home-data";
import { CoverLink, RailHead, ShelfTile } from "@/components/home/parts";
import { LangToggle, useNum, useT } from "@/components/i18n";
import { DiamondBorder, Kalka, Lotus, Tara } from "@/components/kantha/motifs";
import { inReadingList, useLibrary } from "@/components/library-store";
import { useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, EmptyState, Rail, buttonClass } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { friendLogs } from "@/lib/mock/logs";
import { getPerson } from "@/lib/mock/people";
import { publicShelves } from "@/lib/mock/public-shelves";
import { useTerm } from "@/lib/i18n-terms";
import { bookHref } from "@/lib/links";

const isBook = (b: Book | undefined): b is Book => Boolean(b);

export default function Home() {
  const t = useT();
  const n = useNum();
  const { requests } = useSocial();
  const { library } = useLibrary();
  const [progressFor, setProgressFor] = useState<Book | null>(null);

  const reading = Object.entries(library)
    .filter(([, e]) => e.shelf === "reading")
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id, e]) => ({ book: getBook(id), page: e.page }))
    .filter((x): x is { book: Book; page: number } => Boolean(x.book));
  const current = reading[0];

  return (
    <div className="relative">
      <div aria-hidden className="pointer-events-none absolute -top-4 right-0 size-44 overflow-hidden">
        <Lotus className="absolute -right-20 -top-20 size-64 text-forest opacity-10" />
      </div>

      <header className="relative mb-6 flex items-center justify-between">
        <Link href="/" className="lg:invisible" aria-label="Boi-O">
          <Logo className="h-11" />
        </Link>
        <div className="flex items-center gap-1">
          <LangToggle className="lg:hidden" />
          <Link
            href="/search"
            aria-label={t("Search", "খুঁজুন")}
            title={t("Search", "খুঁজুন")}
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <Search size={22} aria-hidden />
          </Link>
          <Link
            href="/activity"
            aria-label={requests.length ? t(`Activity, ${requests.length} new`, `অ্যাক্টিভিটি, ${n(requests.length)} নতুন`) : t("Activity", "অ্যাক্টিভিটি")}
            title={t("Activity", "অ্যাক্টিভিটি")}
            className="relative grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <Bell size={22} aria-hidden />
            {requests.length > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-lime ring-2 ring-bg" aria-hidden />}
          </Link>
        </div>
      </header>

      <div className="relative flex flex-col gap-10">
        {current && (
          <button
            onClick={() => setProgressFor(current.book)}
            className="-mb-4 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 text-left shadow-xs transition-colors hover:border-line-strong"
          >
            <span className="w-8 shrink-0">
              <BookCover book={current.book} size="sm" fill />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-2xs font-semibold uppercase tracking-wider text-ink-soft">{t("Continue reading", "পড়া চলছে")}</span>
              <span className="block truncate font-serif">{current.book.title}</span>
            </span>
            <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-surface-2" aria-hidden>
              <span className="block h-full rounded-full bg-forest" style={{ width: `${Math.round((current.page / current.book.pages) * 100)}%` }} />
            </span>
            <span className="w-9 shrink-0 text-right text-xs tabular-nums text-ink-soft">{n(Math.round((current.page / current.book.pages) * 100))}%</span>
          </button>
        )}

        <BookOfTheWeek />
        {MELA_LIVE && <MelaBlock />}
        <PickedForYou />
        <PopularThisWeek />

        <section aria-labelledby="h-new">
          <RailHead id="h-new" title={t("New releases", "নতুন বই")} href="/browse" />
          <Rail className="gap-3 pb-2 pt-1">
            {newReleases().map((b) => (
              <li key={b.id}>
                <CoverLink book={b} width="w-26" caption={b.author} />
              </li>
            ))}
          </Rail>
        </section>

        <PopularShelves />
        <FromFriends />
      </div>

      {progressFor && <ProgressSheet book={progressFor} open onClose={() => setProgressFor(null)} />}
    </div>
  );
}

function ReadingListToggle({ book }: { book: Book }) {
  const t = useT();
  const toast = useToast();
  const { library, toggleReadingList } = useLibrary();
  const on = inReadingList(library[book.id]);
  const label = on ? t("On your reading list", "পড়ার তালিকায় আছে") : t("Add to reading list", "পড়ার তালিকায় যোগ করুন");
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => {
        toggleReadingList(book.id);
        toast(on ? t("Removed from reading list", "পড়ার তালিকা থেকে সরানো হলো") : t("Added to reading list", "পড়ার তালিকায় যোগ হলো"), on ? "info" : "success");
      }}
      className={`grid size-10 place-items-center rounded-full border transition-colors ${
        on ? "border-forest bg-forest-soft text-forest" : "border-line-strong text-ink hover:bg-surface-2"
      }`}
    >
      {on ? <BookmarkCheck size={18} className="pop" aria-hidden /> : <BookmarkPlus size={18} aria-hidden />}
    </button>
  );
}

function BookOfTheWeek() {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const book = getBook(BOOK_OF_THE_WEEK);
  if (!book) return null;
  return (
    <section aria-labelledby="h-botw" className="stitch relative flex items-end gap-4 overflow-hidden rounded-2xl bg-surface p-5 shadow-xs">
      <Tara className="pointer-events-none absolute -right-8 -top-8 size-32 text-marigold opacity-25" />
      <Link href={bookHref(book.id)} className="relative w-28 shrink-0 shadow-lg" tabIndex={-1} aria-hidden>
        <BookCover book={book} fill />
      </Link>
      <div className="relative flex min-w-0 flex-col gap-1.5">
        <p id="h-botw" className="font-display text-2xs font-extrabold uppercase tracking-[0.15em] text-forest">
          {t("Book of the week", "এই সপ্তাহের বই")}
        </p>
        <p className="font-serif text-2xl leading-tight">{book.title}</p>
        <p className="truncate text-sm text-ink-soft">
          {book.author} · {term(book.genres[0])}
        </p>
        <p className="flex items-center gap-1.5 text-sm text-ink-soft">
          <Stars value={book.rating} size={13} /> <span className="tabular-nums">{n(book.rating)}</span>
        </p>
        <div className="mt-1 flex gap-2">
          <ReadingListToggle book={book} />
          <Link href={bookHref(book.id)} className="inline-flex h-10 items-center rounded-full bg-lime px-4 text-sm font-bold text-on-lime shadow-sm transition hover:brightness-105">
            {t("Details", "বিস্তারিত")}
          </Link>
        </div>
      </div>
    </section>
  );
}

function MelaBlock() {
  const t = useT();
  const n = useNum();
  const stallLabel = (s: string) => t(s, n(s.replace("Pavilion", "প্যাভিলিয়ন").replace("Stall", "স্টল")));
  return (
    <section aria-labelledby="h-mela" className="relative overflow-hidden rounded-2xl bg-surface px-4 pb-4 pt-6 shadow-xs">
      <DiamondBorder className="absolute inset-x-0 top-0 text-rose opacity-50" />
      <RailHead
        id="h-mela"
        title={t("Boi Mela 2027", "বইমেলা ২০২৭")}
        extra={<span className="rounded-md bg-lime px-1.5 py-0.5 text-2xs font-extrabold tracking-wider text-on-lime">{t("LIVE", "চলছে")}</span>}
        href="/boimela"
        more={t("Stall map", "স্টল ম্যাপ")}
      />
      <Rail bleed={false} className="gap-3 pb-2 pt-1">
        {melaBooks().map(({ book, stall }) => (
          <li key={book.id}>
            <CoverLink
              book={book}
              width="w-24"
              caption={<span className="mt-0.5 inline-block rounded-md bg-surface-2 px-1.5 py-0.5 font-semibold text-marigold">{stallLabel(stall)}</span>}
            />
          </li>
        ))}
      </Rail>
      <Link href="/boimela" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-forest underline-offset-4 hover:underline">
        <MapPin size={15} aria-hidden /> {t(`${MELA_NEW_TITLES} new titles at the Mela`, `মেলায় ${n(MELA_NEW_TITLES)}টি নতুন বই`)}
        <ChevronRight size={15} aria-hidden />
      </Link>
    </section>
  );
}

function PickedForYou() {
  const t = useT();
  const { library } = useLibrary();
  const picks = pickedFor(library);
  if (!picks.length) return null;
  return (
    <section aria-labelledby="h-you">
      <RailHead id="h-you" title={t("Picked for you", "আপনার জন্য")} href="/browse" />
      <Rail className="gap-3 pb-2 pt-1">
        {picks.map(({ book, because }) => (
          <li key={book.id}>
            <CoverLink
              book={book}
              width="w-30"
              caption={
                because ? (
                  <>
                    {t("Like ", "")}
                    <span className="font-serif text-ink">{because.title}</span>
                    {t("", "-এর মতো")}
                  </>
                ) : (
                  book.author
                )
              }
            />
          </li>
        ))}
      </Rail>
    </section>
  );
}

function PopularThisWeek() {
  const t = useT();
  const n = useNum();
  return (
    <section aria-labelledby="h-pop">
      <RailHead id="h-pop" title={t("Popular this week", "এই সপ্তাহে জনপ্রিয়")} href="/browse" />
      <Rail as="div" className="gap-2 pb-2 pt-1">
        <ol className="flex gap-2">
          {popularThisWeek().map((b, i) => (
            <li key={b.id} className="shrink-0 snap-start">
              <Link href={bookHref(b.id)} className="group flex items-end" aria-label={`${i + 1}. ${b.title}`}>
                <span
                  aria-hidden
                  className="-mr-3 font-display text-[6.5rem] font-extrabold leading-[0.8] text-transparent opacity-90"
                  style={{ WebkitTextStroke: "2px var(--forest)" }}
                >
                  {n(i + 1)}
                </span>
                <span className="relative w-22 transition-transform duration-200 group-hover:-translate-y-0.5">
                  <BookCover book={b} fill />
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </Rail>
    </section>
  );
}

function PopularShelves() {
  const t = useT();
  const shelves = [...publicShelves].sort((a, b) => b.saves - a.saves);
  return (
    <section aria-labelledby="h-shelves">
      <RailHead id="h-shelves" title={t("Popular shelves", "জনপ্রিয় শেলফ")} href="/search?type=shelf" />
      <Rail className="gap-3 pb-2 pt-1">
        {shelves.map((s) => (
          <li key={s.id} className="w-44 shrink-0">
            <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
          </li>
        ))}
      </Rail>
    </section>
  );
}

function FromFriends() {
  const t = useT();
  const { stateOf } = useSocial();
  const logs = friendLogs.filter((l) => stateOf(l.handle) === "following");
  return (
    <section aria-labelledby="h-friends" className="relative">
      <Kalka className="pointer-events-none absolute -left-10 -top-4 h-24 w-18 rotate-12 text-rose opacity-15" />
      <RailHead id="h-friends" title={t("New from friends", "বন্ধুদের নতুন")} href="/activity" more={t("Activity", "অ্যাক্টিভিটি")} />
      {logs.length === 0 ? (
        <EmptyState
          compact
          title={t("Follow readers to see their logs", "পাঠকদের ফলো করুন")}
          action={
            <Link href="/community" className={buttonClass("secondary", "sm")}>
              {t("Find readers", "পাঠক খুঁজুন")}
            </Link>
          }
        />
      ) : (
        <Rail className="gap-3 pb-2 pt-1">
          {logs.map((l) => {
            const b = getBook(l.bookId);
            const who = getPerson(l.handle);
            if (!isBook(b)) return null;
            return (
              <li key={l.id} className="w-24 shrink-0">
                <Link
                  href="/activity"
                  className="group flex flex-col items-center gap-1"
                  aria-label={`${who?.name ?? l.handle}: ${b.title}${l.rating ? `, ${l.rating}★` : ""}${l.review ? `, ${t("review", "রিভিউ")}` : ""}`}
                >
                  <span className="block w-full transition-transform duration-200 group-hover:-translate-y-0.5">
                    <BookCover book={b} fill />
                  </span>
                  <span className="relative -mt-5 rounded-full ring-2 ring-bg">
                    <Avatar name={who?.name ?? l.handle} size="sm" />
                  </span>
                  <span className="flex items-center gap-1">
                    {l.rating ? <Stars value={l.rating} size={10} /> : null}
                    {l.review && <AlignLeft size={12} className="text-ink-soft" aria-hidden />}
                  </span>
                </Link>
              </li>
            );
          })}
        </Rail>
      )}
    </section>
  );
}
