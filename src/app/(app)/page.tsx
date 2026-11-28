"use client";

import { Bell, BellOff, CheckCheck, ChevronRight, Flame, Heart, LayoutGrid, MapPin, Plus, Rss, UserPlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ProgressSheet } from "@/components/book-actions";
import { useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { useMyPosts } from "@/components/social/my-posts";
import { PostCard } from "@/components/social/post-card";
import { Avatar, Button, EmptyState, IconButton, SectionHead, Tabs, Rail, buttonClass } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { posts } from "@/lib/mock/social";

type FeedTab = "foryou" | "following" | "trending" | "latest";
const feedTabs = [
  { id: "foryou", label: "For You" },
  { id: "following", label: "Following" },
  { id: "trending", label: "Trending" },
  { id: "latest", label: "Latest" },
] as const;

// Mock notifications (UI only).
type Notif = { id: string; who?: string; href: string; icon: typeof Heart; text: React.ReactNode; ago: string };
const demoNotifs: Notif[] = [
  { id: "n1", who: "Nusrat", href: "/u/nusrat.reads", icon: Heart, text: <>liked your rating of <span className="font-serif">সোনার কেল্লা</span></>, ago: "2h" },
  { id: "n2", who: "Tanvir", href: "/u/tanvir", icon: UserPlus, text: "started following you", ago: "5h" },
  { id: "n3", href: "/profile", icon: Flame, text: "7-day reading streak", ago: "1d" },
];

export default function Home() {
  const { library } = useLibrary();
  const [progressFor, setProgressFor] = useState<Book | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifs, setNotifs] = useState(demoNotifs);
  const [tab, setTab] = useState<FeedTab>("foryou");
  const { posts: mine } = useMyPosts();
  // Your own posts lead your feed. Community posts live in the community; "Latest" is public only.
  const ownInTab = mine.filter(
    (p) => p.audience !== "community" && (tab === "foryou" || tab === "following" || (tab === "latest" && p.audience === "public"))
  );
  const feed = [...ownInTab, ...posts.filter((p) => p.feeds.includes(tab))];

  const reading = Object.entries(library)
    .filter(([, e]) => e.shelf === "reading")
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id, e]) => ({ book: getBook(id), entry: e }))
    .filter((x): x is { book: Book; entry: (typeof library)[string] } => Boolean(x.book));

  return (
    <>
      <header className="mb-6 flex items-center justify-between">
        <span className="font-serif text-3xl text-forest lg:invisible">Boi-O</span>
        <div className="flex items-center">
          <IconButton
            label={notifs.length ? `Notifications, ${notifs.length} new` : "Notifications"}
            onClick={() => setNotifOpen(true)}
            className="relative"
          >
            <Bell size={22} aria-hidden />
            {notifs.length > 0 && (
              <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-gold ring-2 ring-bg" aria-hidden />
            )}
          </IconButton>
          <Link
            href="/more"
            aria-label="More"
            title="More"
            className="grid size-11 place-items-center rounded-full transition-colors hover:bg-surface-2"
          >
            <LayoutGrid size={22} aria-hidden />
          </Link>
        </div>
      </header>

      <section aria-label="Continue reading" className="mb-8">
        <SectionHead title="Reading" href="/library" />
        {reading.length === 0 ? (
          <EmptyState
            compact
            title="Nothing on the go"
            action={
              <Link href="/discover" className={buttonClass("secondary", "sm")}>
                Find your next book
              </Link>
            }
          />
        ) : (
          <Rail className="gap-4 pb-3 pt-1">
            {reading.map(({ book, entry }) => {
              const pct = Math.round((entry.page / book.pages) * 100);
              return (
                <li key={book.id} className="w-28 shrink-0">
                  <button
                    onClick={() => setProgressFor(book)}
                    className="group block w-full rounded-lg text-left"
                    aria-label={`Update progress: ${book.title}, ${pct}%`}
                  >
                    <span className="block transition-transform duration-200 group-hover:-translate-y-0.5">
                      <BookCover book={book} />
                    </span>
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                      <span className="block h-full rounded-full bg-forest" style={{ width: `${pct}%` }} />
                    </span>
                    <span className="mt-1 block text-xs text-ink-soft" aria-hidden>
                      {pct}%
                    </span>
                  </button>
                </li>
              );
            })}
          </Rail>
        )}
      </section>

      <Link
        href="/boimela"
        className="card-hover mb-8 flex min-h-14 items-center gap-3 rounded-2xl bg-forest px-4 py-3 text-on-forest shadow-sm"
      >
        <MapPin size={20} aria-hidden className="shrink-0" />
        <span className="min-w-0 truncate font-medium">Boi Mela 2027</span>
        <span className="ml-auto flex shrink-0 items-center gap-0.5 text-sm text-on-forest/85">
          Find stalls <ChevronRight size={16} aria-hidden />
        </span>
      </Link>

      <section aria-label="Feed">
        <Tabs label="Feed" tabs={feedTabs} value={tab} onChange={setTab} />
        {feed.length === 0 ? (
          <EmptyState
            compact
            icon={Rss}
            title="Nothing here yet"
            action={
              <Link href="/compose" className={buttonClass("secondary", "sm")}>
                <Plus size={16} aria-hidden /> New post
              </Link>
            }
          />
        ) : (
          <ul key={tab} className="stagger flex flex-col divide-y divide-line">
            {feed.map((p) => (
              <li key={p.id}>
                <PostCard post={p} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <Link
        href="/compose"
        aria-label="New post"
        title="New post"
        className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] right-4 z-30 grid size-14 place-items-center rounded-full bg-forest text-on-forest shadow-lg transition hover:shadow-xl hover:brightness-110 lg:hidden"
      >
        <Plus size={26} aria-hidden />
      </Link>

      {progressFor && (
        <ProgressSheet book={progressFor} open onClose={() => setProgressFor(null)} />
      )}

      <Sheet open={notifOpen} onClose={() => setNotifOpen(false)} title="Notifications">
        {notifs.length === 0 ? (
          <EmptyState compact icon={BellOff} title="You're all caught up" />
        ) : (
          <>
            <div className="-mt-2 mb-2 flex justify-end">
              <Button variant="ghost" size="sm" className="-mr-3 text-forest" onClick={() => setNotifs([])}>
                <CheckCheck size={16} aria-hidden /> Mark all read
              </Button>
            </div>
            <ul className="-mx-2 flex flex-col gap-1">
              {notifs.map((n) => (
                <li key={n.id}>
                  <Link
                    href={n.href}
                    onClick={() => setNotifOpen(false)}
                    className="flex min-h-14 items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2"
                  >
                    <span className="relative shrink-0">
                      {n.who ? (
                        <Avatar name={n.who} size="sm" />
                      ) : (
                        <span className="grid size-9 place-items-center rounded-full bg-gold-soft text-gold" aria-hidden>
                          <n.icon size={18} />
                        </span>
                      )}
                      {n.who && (
                        <span
                          className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full bg-surface text-forest shadow-xs ring-1 ring-line"
                          aria-hidden
                        >
                          <n.icon size={11} />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1 text-body leading-snug">
                      {n.who && <b>{n.who} </b>}
                      {n.text}
                    </span>
                    <span className="shrink-0 text-2xs text-ink-soft">{n.ago}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Sheet>
    </>
  );
}
