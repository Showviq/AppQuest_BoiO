"use client";

import { By } from "@/components/names";
import { Bell, BookmarkCheck, BookmarkPlus, Ellipsis, EyeOff, LayoutGrid, Search } from "lucide-react";
import Link from "@/components/link";
import { Logo } from "@/components/logo";
import { useState } from "react";
import { WorkTile } from "@/components/catalog/parts";
import type { WorkHit } from "@/server/catalog/db";
import { BookCover } from "@/components/book-cover";
import { BOOK_OF_THE_WEEK, pickedFor, popularThisWeek } from "@/components/home/home-data";
import { type SectionId, arrange, useHomePrefs } from "@/components/home/home-layout";
import { ClassicsFeature, FairOrWeekend, FriendsStrip, MagazineLead, PiecesRail, ReadersHighlightsRail, ReadersReviewsRail, SeasonSlot, useFairOrWeekend } from "@/components/home/sections";
import { exploreLinks } from "@/components/nav";
import { ContinueRow, TodayCard } from "@/components/home/today";
import { YearInBooksCard } from "@/components/home/year-card";
import { PopularCharacters } from "@/components/characters/rows";
import { BoioPoll } from "@/components/polls/poll-view";
import { Sheet } from "@/components/sheet";
import { CoverLink, RailHead, ShelfTile } from "@/components/home/parts";
import { LangToggle, useNum, useT } from "@/components/i18n";
import { Lotus, Tara } from "@/components/kantha/motifs";
import { inReadingList, useLibrary } from "@/components/library-store";
import { useReading } from "@/components/library/use-reading";
import { useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Rail } from "@/components/ui";
import { type Book, getBook, setCatalogCovers } from "@/lib/mock-data";
import { seasonNow } from "@/lib/mock/home-editorial";
import { highlightsOf, logsOf, shelvesOf, useItems } from "@/components/social/use-items";
import type { ActivityItem } from "@/lib/activity";
import type { PublicShelf } from "@/lib/reader-data";
import { useTerm } from "@/lib/i18n-terms";
import type { Poll } from "@/lib/polls";
import { bookHref } from "@/lib/links";

/** Home (docs/app/screens.md, D-059). Year in Books sits in the side nav on wide screens, here on phones. */
type Live = { newBooks: WorkHit[]; popularBooks: WorkHit[]; characters: { id: string; hearts: number }[]; poll: Poll | null };
export function HomeView({ covers, ...live }: Live & { covers: Record<string, string | null> }) {
  setCatalogCovers(covers); // before any section reads a sample book
  const t = useT();
  const n = useNum();
  const { requests } = useSocial();
  // One request for all that Home shows of other readers.
  const popular = useItems("/api/popular?kinds=reviews,highlights,shelves");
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
            href="/community?feed=incoming"
            aria-label={requests.length ? t(`Notifications, ${requests.length} new`, `নোটিফিকেশন, ${n(requests.length)} নতুন`) : t("Notifications", "নোটিফিকেশন")}
            title={t("Notifications", "নোটিফিকেশন")}
            className="relative grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <Bell size={22} aria-hidden />
            {requests.length > 0 && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-lime ring-2 ring-bg" aria-hidden />}
          </Link>
          {/* More left the phone tab bar for Discover (D-059); the side nav keeps it on wide screens. */}
          <Link
            href="/more"
            aria-label={t("More", "আরও")}
            title={t("More", "আরও")}
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2 lg:hidden"
          >
            <LayoutGrid size={22} aria-hidden />
          </Link>
        </div>
      </header>

      <div className="relative flex flex-col gap-8">
        <ExploreRow />
        <TodayCard highlights={highlightsOf(popular.items)} />
        <div className="empty:hidden lg:hidden">
          <YearInBooksCard />
        </div>
        <ContinueRow />
        <Sections {...live} popular={popular.items} ready={popular.ready || popular.failed} />
      </div>
    </div>
  );
}

/** Explore on phones and tablets: the right rail's Explore links as one row of chips (hidden where the rail shows). */
function ExploreRow() {
  const t = useT();
  return (
    <nav aria-label={t("Explore", "ঘুরে দেখুন")} className="xl:hidden">
      <Rail as="div" className="gap-2">
        {exploreLinks.map(({ href, en, bn, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-line bg-surface px-4 text-sm shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2"
          >
            <Icon size={15} className="text-forest" aria-hidden /> {t(en, bn)}
          </Link>
        ))}
      </Rail>
    </nav>
  );
}

/** One personalised section: heading with "All" and an overflow menu (Show less); taps are counted. */
function Frame({ id, title, href, more, className, onLess, onTap, children }: {
  id: SectionId;
  title: string;
  href?: string;
  more?: string;
  className?: string;
  onLess: () => void;
  onTap: () => void;
  children: React.ReactNode;
}) {
  const t = useT();
  const [menu, setMenu] = useState(false);
  return (
    <section
      aria-labelledby={`h-${id}`}
      className={className}
      onClickCapture={(e) => {
        if ((e.target as HTMLElement).closest("a,button:not([data-menu])")) onTap();
      }}
    >
      <RailHead
        id={`h-${id}`}
        title={title}
        href={href}
        more={more}
        extra={
          <button
            type="button"
            data-menu
            onClick={() => setMenu(true)}
            aria-label={t(`${title}: options`, `${title}: অপশন`)}
            className="grid size-8 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
          >
            <Ellipsis size={18} aria-hidden />
          </button>
        }
      />
      {children}
      <Sheet open={menu} onClose={() => setMenu(false)} title={title}>
        <button
          type="button"
          onClick={() => {
            setMenu(false);
            onLess();
          }}
          className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2"
        >
          <EyeOff size={18} aria-hidden /> {t("Show less", "কম দেখান")}
        </button>
      </Sheet>
    </section>
  );
}

/**
 * Home sections in the reader's order (docs/app/screens.md): a short summary of every feature, each linking
 * to its own page (D-059). Groups are in Explore, not here.
 */
function Sections({ newBooks, popularBooks, characters, poll, popular, ready }: Live & { popular: ActivityItem[]; ready: boolean }) {
  const t = useT();
  const toast = useToast();
  const { library } = useLibrary();
  const highlights = highlightsOf(popular);
  const home = useHomePrefs();
  const starter = Object.keys(library).length === 0;
  const { fair, weekend } = useFairOrWeekend();
  const season = seasonNow();

  const available: SectionId[] = [
    "friends",
    "picked",
    ...(newBooks.length >= 4 ? (["new"] as const) : []),
    "classics",
    "popular",
    ...(!ready || highlights.length ? (["highlight"] as const) : []),
    "reviews",
    "pieces",
    ...(fair || weekend.length ? (["events"] as const) : []),
    "botw",
    ...(season ? (["season"] as const) : []),
    "magazine",
    "shelves",
    ...(characters.length ? (["characters"] as const) : []),
    ...(poll ? (["poll"] as const) : []),
  ];
  const order = arrange(available, home.prefs, starter);
  const hidden = home.prefs.less.length;

  const titles: Record<SectionId, [string, string, string?, string?]> = {
    friends: ["New from following", "যাঁদের ফলো করেন", "/community"],
    new: ["New books", "নতুন বই", "/browse?sort=newest"],
    picked: starter ? ["Popular picks", "জনপ্রিয় বই", "/browse"] : ["Picked for you", "আপনার জন্য", "/browse"],
    classics: ["Illustrated Classics", "চিত্রকথা", "/classics"],
    popular: ["Popular this week", "এই সপ্তাহে জনপ্রিয়", "/browse"],
    highlight: ["From readers' highlights", "পাঠকদের হাইলাইট", "/highlights/browse"],
    reviews: ["From readers' reviews", "পাঠকদের রিভিউ", "/reviews"],
    pieces: ["New pieces", "নতুন রচনা", "/pieces"],
    events: fair ? ["Book fair", "বইমেলা", "/events"] : ["This weekend", "এই সপ্তাহান্তে", "/events"],
    botw: ["Book of the week", "এই সপ্তাহের বই"],
    season: season ? [season.en, season.bn] : ["", ""],
    magazine: ["Magazine", "সাময়িকী", "/magazine"],
    shelves: ["Popular shelves", "জনপ্রিয় শেলফ", "/search?type=shelf"],
    characters: ["Popular characters", "জনপ্রিয় চরিত্র", "/characters"],
    poll: ["Boi-O asks", "বই-ও জানতে চায়", "/polls"],
  };
  const body: Record<SectionId, React.ReactNode> = {
    friends: <FriendsStrip />,
    // a new reader has no taste to go by yet: the catalog's popular books, live
    picked: starter && popularBooks.length >= 4 ? <HitRail hits={popularBooks} label={t("Popular picks", "জনপ্রিয় বই")} /> : <PickedForYou />,
    new: <HitRail hits={newBooks} label={t("New books", "নতুন বই")} />,
    classics: <ClassicsFeature />,
    popular: <PopularThisWeek />,
    highlight: <ReadersHighlightsRail pool={highlights} />,
    reviews: <ReadersReviewsRail pool={logsOf(popular)} />,
    pieces: <PiecesRail />,
    events: <FairOrWeekend />,
    botw: <BookOfTheWeek />,
    season: <SeasonSlot />,
    magazine: <MagazineLead />,
    shelves: <PopularShelves shelves={shelvesOf(popular)} />,
    characters: <PopularCharacters list={characters} />,
    poll: poll && <BoioPoll poll={poll} />,
  };

  return (
    <>
      {order.map((id) => {
        const [en, bn, href] = titles[id];
        return (
          <Frame
            key={id}
            id={id}
            title={t(en, bn)}
            href={href}
            onTap={() => home.tap(id)}
            onLess={() => {
              home.showLess(id);
              toast(t("Shown less", "কম দেখানো হবে"), "info", { label: t("Undo", "ফেরান"), onClick: () => home.undoLess(id) });
            }}
          >
            {body[id]}
          </Frame>
        );
      })}
      {hidden > 0 && (
        <button type="button" onClick={home.reset} className="self-center text-sm font-medium text-forest hover:underline">
          {t("Reset Home order", "হোমের ক্রম আগের মতো করুন")}
        </button>
      )}
    </>
  );
}

function ReadingListToggle({ book }: { book: Book }) {
  const t = useT();
  const go = useReading();
  const { library } = useLibrary();
  const on = inReadingList(library[book.id]);
  const label = on ? t("On your reading list", "পড়ার তালিকায় আছে") : t("Add to reading list", "পড়ার তালিকায় যোগ করুন");
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      title={label}
      onClick={() => (on ? go.clear(book.id) : go.want(book.id))}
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
    <div className="stitch relative flex items-end gap-4 overflow-hidden rounded-2xl bg-surface p-5 shadow-xs">
      <Tara className="pointer-events-none absolute -right-8 -top-8 size-32 text-marigold opacity-25" />
      <Link href={bookHref(book.id)} className="relative w-28 shrink-0 shadow-lg" tabIndex={-1} aria-hidden>
        <BookCover book={book} fill />
      </Link>
      <div className="relative flex min-w-0 flex-col gap-1.5">
        <p className="font-serif text-2xl leading-tight">{book.title}</p>
        <p className="truncate text-sm text-ink-soft">
          <By b={book} /> · {term(book.genres[0])}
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
    </div>
  );
}

function HitRail({ hits, label }: { hits: WorkHit[]; label: string }) {
  return (
    <Rail className="gap-4 pb-2 pt-1" label={label}>
      {hits.map((h) => (
        <li key={h.work_id}>
          <WorkTile h={h} />
        </li>
      ))}
    </Rail>
  );
}

function PickedForYou() {
  const t = useT();
  const { library } = useLibrary();
  const picks = pickedFor(library);
  if (!picks.length) return null;
  return (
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
                  <By b={book} />
                )
              }
            />
          </li>
        ))}
    </Rail>
  );
}

function PopularThisWeek() {
  const t = useT();
  const n = useNum();
  return (
      <Rail as="div" className="gap-2 pb-2 pt-1" label={t("Popular this week", "এই সপ্তাহে জনপ্রিয়")}>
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
  );
}

function PopularShelves({ shelves }: { shelves: PublicShelf[] }) {
  const t = useT();
  return (
      <Rail className="gap-3 pb-2 pt-1" label={t("Popular shelves", "জনপ্রিয় শেলফ")}>
        {shelves.map((s) => (
          <li key={s.id} className="w-44 shrink-0">
            <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
          </li>
        ))}
      </Rail>
  );
}
