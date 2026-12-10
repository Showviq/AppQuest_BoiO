"use client";

// My library (D-018): what I'm reading now (quick progress), the year so far,
// then Read (a real bookshelf), Reading list (covers to start) and Owned (my
// copies). Status is one of Reading · Reading list · Read; shelves live in /shelves.

import { BookHeart, BookOpen, Bookmark, ChartPie, ChevronRight, NotebookPen, PackageOpen, Play, Target } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ProgressSheet } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { useShelves } from "@/components/library/shelves-store";
import { type Entry, statusLabel, useLibrary } from "@/components/library-store";
import { LogSheet } from "@/components/log/log-sheet";
import { ShelfGrid } from "@/components/profile/bookshelf";
import { readAt } from "@/components/profile/profile-tabs";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { EmptyState, PageTitle, Tabs, buttonClass, cn } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

type Tab = "read" | "list" | "owned";
const TABS: Tab[] = ["read", "list", "owned"];
const QUICK = 10;

// Same demo baseline and goal storage as /goals, so the numbers agree.
const GOALS_KEY = "boio-goals";
const DEMO_BOOKS_THIS_YEAR = 17;
const DEMO_PAGES_THIS_YEAR = 4120;

export default function LibraryPage() {
  return (
    <Suspense>
      <Library />
    </Suspense>
  );
}

function Ring({ value, size = 48, stroke = 4, className = "" }: { value: number; size?: number; stroke?: number; className?: string }) {
  const r = size / 2 - stroke;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, value));
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className={cn("-rotate-90", className)}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.2} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - pct)}
        className="transition-[stroke-dashoffset] duration-500 motion-reduce:transition-none"
      />
    </svg>
  );
}

function Library() {
  const t = useT();
  const num = useNum();
  const toast = useToast();
  const router = useRouter();
  const params = useSearchParams();
  const { library, addPages, toggleReading } = useLibrary();
  const { shelves } = useShelves();
  const { logs } = useSocial();
  const fromUrl = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(fromUrl && TABS.includes(fromUrl) ? fromUrl : "read");
  const [progressFor, setProgressFor] = useState<Book | null>(null);
  const [logFor, setLogFor] = useState<string | null>(null);
  const [goal, setGoal] = useState(24);

  useEffect(() => {
    try {
      const g = JSON.parse(localStorage.getItem(GOALS_KEY) ?? "{}");
      if (typeof g.yearBooks === "number" && g.yearBooks > 0) setGoal(g.yearBooks);
    } catch {}
  }, []);

  const changeTab = (next: Tab) => {
    setTab(next);
    router.replace(next === "read" ? "/library" : `/library?tab=${next}`, { scroll: false });
  };

  const all = Object.entries(library)
    .map(([id, e]) => ({ id, e, b: getBook(id) }))
    .filter((x): x is { id: string; e: Entry; b: Book } => Boolean(x.b));
  const newest = (a: { e: Entry }, b: { e: Entry }) => b.e.updated - a.e.updated;
  const reading = all.filter((x) => x.e.shelf === "reading").sort(newest);
  const list = all.filter((x) => x.e.shelf === "want").sort(newest);
  const owned = all.filter((x) => x.e.owned).sort(newest);
  const lastLog = (id: string) => logs.find((l) => l.bookId === id);
  const read = all
    .filter((x) => x.e.shelf === "read")
    .map((x) => ({ ...x, at: readAt(x.e, lastLog(x.id)), rating: x.e.rating ?? lastLog(x.id)?.rating }))
    .sort((a, b) => b.at - a.at);

  const booksYear = DEMO_BOOKS_THIS_YEAR + read.length;
  const pagesYear = DEMO_PAGES_THIS_YEAR + all.reduce((n, x) => n + x.e.page, 0);
  const year = new Date().getFullYear();

  const quick = (b: Book, e: Entry) => {
    addPages(b.id, QUICK, b.pages);
    if (e.page + QUICK >= b.pages) {
      toast(t("Finished! Marked as read", "শেষ! পড়া হয়েছে"), "success");
      setLogFor(b.id);
    } else toast(`+${num(QUICK)} ${t("pages", "পৃষ্ঠা")}`, "success");
  };

  const tools = [
    { href: "/diary", label: t("Diary", "ডায়েরি"), icon: NotebookPen },
    { href: "/goals", label: t("Goals", "লক্ষ্য"), icon: Target },
    { href: "/stats", label: t("Stats", "পরিসংখ্যান"), icon: ChartPie },
    { href: "/shelves", label: `${t("Shelves", "শেলফ")} ${num(shelves.length)}`, icon: BookHeart },
  ];

  return (
    <>
      <PageTitle>{t("Library", "লাইব্রেরি")}</PageTitle>

      <nav aria-label={t("Reading tools", "পড়ার টুল")} className="no-scrollbar -mx-4 mb-4 overflow-x-auto px-4 lg:-mx-8 lg:px-8">
        <ul className="flex w-max gap-2">
          {tools.map(({ href, label, icon: Icon }) => (
            <li key={href}>
              <Link
                href={href}
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line bg-surface px-3.5 text-sm font-medium shadow-xs transition-colors hover:bg-surface-2"
              >
                <Icon size={15} className="text-forest" aria-hidden /> {label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Reading now */}
      <section aria-labelledby="lib-now" className="stitch relative isolate overflow-hidden rounded-3xl bg-forest p-4 text-on-forest shadow-sm">
        <Kalka className="pointer-events-none absolute -right-4 -top-6 -z-10 h-36 w-28 opacity-15" />
        <h2 id="lib-now" className="mb-3 flex items-baseline gap-2 font-display text-lg font-bold">
          {t("Reading now", "এখন পড়ছি")}
          {reading.length > 0 && <span className="text-sm font-medium tabular-nums opacity-75">{num(reading.length)}</span>}
        </h2>

        {reading.length === 0 ? (
          <div className="flex flex-col items-start gap-3 pb-1">
            <p className="text-sm opacity-85">{t("Nothing on the go.", "এখন কিছু পড়ছেন না।")}</p>
            {list.length > 0 ? (
              <button
                type="button"
                onClick={() => changeTab("list")}
                className="inline-flex h-10 items-center gap-1.5 rounded-full bg-on-forest px-4 text-sm font-semibold text-forest transition hover:brightness-95"
              >
                <Bookmark size={15} aria-hidden /> {t("Pick from your reading list", "পড়ার তালিকা থেকে বাছুন")}
              </button>
            ) : (
              <Link
                href="/discover"
                className="inline-flex h-10 items-center rounded-full bg-on-forest px-4 text-sm font-semibold text-forest transition hover:brightness-95"
              >
                {t("Discover books", "বই খুঁজুন")}
              </Link>
            )}
          </div>
        ) : (
          <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-1">
            {reading.map(({ id, e, b }) => {
              const pct = Math.round((e.page / b.pages) * 100);
              return (
                <li
                  key={id}
                  className={cn(
                    "flex shrink-0 snap-start gap-3 rounded-2xl bg-on-forest/10 p-3",
                    reading.length > 1 ? "w-[86%] sm:w-[22rem]" : "w-full sm:max-w-md"
                  )}
                >
                  <Link href={bookHref(id)} className="block w-20 shrink-0 rounded-md">
                    <BookCover book={b} size="sm" fill />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <Link href={bookHref(id)} className="line-clamp-2 font-serif text-lg leading-snug hover:underline">
                      {b.title}
                    </Link>
                    <p className="truncate text-xs opacity-75">{b.author}</p>
                    <div className="mt-2 flex items-center gap-2">
                      <span className="relative grid place-items-center">
                        <Ring value={pct / 100} size={40} />
                        <span className="absolute text-2xs font-bold tabular-nums">{num(pct)}%</span>
                      </span>
                      <span className="text-sm tabular-nums">
                        {t("p.", "পৃ.")} {num(e.page)} <span className="opacity-70">/ {num(b.pages)}</span>
                      </span>
                    </div>
                    <div className="mt-auto flex gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => quick(b, e)}
                        aria-label={t(`Add ${QUICK} pages to ${b.titleAlt}`, `${b.title}: আরও ${num(QUICK)} পৃষ্ঠা`)}
                        className="inline-flex h-9 items-center rounded-full bg-on-forest px-3 text-sm font-semibold tabular-nums text-forest transition hover:brightness-95 active:scale-95 motion-reduce:active:scale-100"
                      >
                        +{num(QUICK)}
                      </button>
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setProgressFor(b)}
                        className="inline-flex h-9 items-center rounded-full border border-on-forest/40 px-3 text-sm font-medium transition-colors hover:bg-on-forest/10"
                      >
                        {t("Update", "আপডেট")}
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* The year so far */}
      <Link
        href="/goals"
        className="card-hover mt-3 flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs"
      >
        <span className="relative grid shrink-0 place-items-center text-forest">
          <Ring value={booksYear / goal} size={52} stroke={5} />
          <span className="absolute text-xs font-bold tabular-nums text-ink">{num(Math.min(100, Math.round((booksYear / goal) * 100)))}%</span>
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium">
            <b className="tabular-nums">{num(booksYear)}</b>
            <span className="text-ink-soft">
              {" "}/ {num(goal)} {t("books in", "বই,")} {num(year)}
            </span>
          </span>
          <span className="block text-sm text-ink-soft">
            {num(pagesYear.toLocaleString("en-US"))} {t("pages read", "পৃষ্ঠা পড়েছেন")}
          </span>
        </span>
        <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
      </Link>

      <div className="mt-8">
        <Tabs
          label={t("Your books", "আপনার বই")}
          value={tab}
          onChange={changeTab}
          tabs={[
            { id: "read", label: <TabLabel text={t("Read", "পড়েছি")} n={num(read.length)} /> },
            { id: "list", label: <TabLabel text={t("Reading list", "পড়ার তালিকা")} n={num(list.length)} /> },
            { id: "owned", label: <TabLabel text={t("Owned", "নিজের কপি")} n={num(owned.length)} /> },
          ]}
        />
      </div>

      <div role="tabpanel">
        {tab === "read" &&
          (read.length === 0 ? (
            <EmptyState compact icon={BookOpen} title={t("No books read yet", "এখনো কোনো বই পড়া হয়নি")} />
          ) : (
            <ShelfGrid caption="rating" items={read.map(({ id, rating }) => ({ id, rating }))} />
          ))}

        {tab === "list" &&
          (list.length === 0 ? (
            <EmptyState
              compact
              icon={Bookmark}
              title={t("Reading list is empty", "পড়ার তালিকা খালি")}
              action={
                <Link href="/discover" className={buttonClass("primary", "sm")}>
                  {t("Discover books", "বই খুঁজুন")}
                </Link>
              }
            />
          ) : (
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5">
              {list.map(({ id, b }) => (
                <li key={id} className="flex min-w-0 flex-col">
                  <Link href={bookHref(id)} className="block rounded-md">
                    <BookCover book={b} size="sm" fill />
                  </Link>
                  <p className="mt-1.5 truncate text-sm font-medium">{b.title}</p>
                  <button
                    type="button"
                    onClick={() => {
                      toggleReading(id);
                      toast(t("Reading now", "এখন পড়ছেন"), "success");
                    }}
                    className="mt-1.5 inline-flex h-9 items-center justify-center gap-1 rounded-full bg-forest-soft px-2 text-xs font-semibold text-forest transition hover:brightness-95"
                  >
                    <Play size={12} fill="currentColor" aria-hidden /> {t("Start reading", "পড়া শুরু")}
                  </button>
                </li>
              ))}
            </ul>
          ))}

        {tab === "owned" &&
          (owned.length === 0 ? (
            <EmptyState
              compact
              icon={PackageOpen}
              title={t("No copies yet", "এখনো কোনো কপি নেই")}
              body={t("Tap “I own a copy” on a book to shelve it here.", "বইয়ের পাতায় “আমার কপি আছে” চাপুন।")}
            />
          ) : (
            <ShelfGrid
              caption="note"
              items={owned.map(({ id, e }) => ({
                id,
                note: e.forSale ? (
                  <span className="font-semibold text-marigold">{t("For sale", "বিক্রি হবে")}</span>
                ) : (
                  statusLabel(e.shelf, t)
                ),
              }))}
            />
          ))}
      </div>

      {progressFor && (
        <ProgressSheet
          book={progressFor}
          open
          onClose={() => setProgressFor(null)}
          onFinish={() => {
            setLogFor(progressFor.id);
            setProgressFor(null);
          }}
        />
      )}
      <LogSheet open={logFor !== null} onClose={() => setLogFor(null)} bookId={logFor ?? undefined} />
    </>
  );
}

function TabLabel({ text, n }: { text: string; n: string }) {
  return (
    <>
      {text} <span className="font-normal tabular-nums text-ink-soft">{n}</span>
    </>
  );
}
