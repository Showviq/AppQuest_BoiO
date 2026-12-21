"use client";

// My library (D-018, D-027): the hub for my books. Segment bar Books · Diary · Shelves ·
// Highlights; then Reading now (quick progress) and tabs Read · Reading list · Not finished ·
// Owned. Goals and Stats belong to the Profile.

import { BookOpen, BookX, Bookmark, PackageOpen, Play } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ProgressSheet } from "@/components/book-actions";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { LibraryNav } from "@/components/library/library-nav";
import { StillReadingPrompt } from "@/components/library/not-finished-notice";
import { type Entry, statusLabel, useLibrary } from "@/components/library-store";
import { LogSheet } from "@/components/log/log-sheet";
import { ShelfGrid } from "@/components/profile/bookshelf";
import { readAt } from "@/components/profile/profile-tabs";
import { useSocial } from "@/components/social/social-store";
import { useToast } from "@/components/toast";
import { EmptyState, PageTitle, Rail, Tabs, buttonClass, cn } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

type Tab = "read" | "list" | "dnf" | "owned";
const TABS: Tab[] = ["read", "list", "dnf", "owned"];
/** Quick progress steps on the Reading now cards (D-028). */
const QUICK = [1, 10] as const;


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
  const { library, addPages, toggleReading, resumeReading } = useLibrary();
  const { logs } = useSocial();
  const fromUrl = params.get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(fromUrl && TABS.includes(fromUrl) ? fromUrl : "read");
  const [progressFor, setProgressFor] = useState<Book | null>(null);
  const [logFor, setLogFor] = useState<string | null>(null);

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
  const dnf = all.filter((x) => x.e.shelf === "dnf").sort(newest);
  const lastLog = (id: string) => logs.find((l) => l.bookId === id);
  const read = all
    .filter((x) => x.e.shelf === "read")
    .map((x) => ({ ...x, at: readAt(x.e, lastLog(x.id)), rating: x.e.rating ?? lastLog(x.id)?.rating }))
    .sort((a, b) => b.at - a.at);


  const quick = (b: Book, e: Entry, n: number) => {
    addPages(b.id, n, b.pages);
    // An unknown total (0, also while the catalog book loads) never finishes the book.
    if (b.pages > 0 && e.page + n >= b.pages) {
      toast(t("Finished! Marked as read", "শেষ! পড়া হয়েছে"), "success");
      setLogFor(b.id);
    } else toast(`+${num(n)} ${n === 1 ? t("page", "পৃষ্ঠা") : t("pages", "পৃষ্ঠা")}`, "success");
  };


  return (
    <>
      <PageTitle>{t("Library", "লাইব্রেরি")}</PageTitle>

      <LibraryNav />
      <StillReadingPrompt className="mb-3" />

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
          <Rail bleed={false} label={t("Reading now", "এখন পড়ছি")} className="gap-3 pb-1">
            {reading.map(({ id, e, b }) => {
              const pct = b.pages > 0 ? Math.min(100, Math.round((e.page / b.pages) * 100)) : null;
              return (
                <li
                  key={id}
                  className={cn(
                    "flex shrink-0 gap-3 rounded-2xl bg-on-forest/10 p-3",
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
                      {pct !== null && (
                        <span className="relative grid place-items-center">
                          <Ring value={pct / 100} size={40} />
                          <span className="absolute text-2xs font-bold tabular-nums">{num(pct)}%</span>
                        </span>
                      )}
                      <span className="text-sm tabular-nums">
                        {t("p.", "পৃ.")} {num(e.page)}
                        {pct !== null && <span className="opacity-70"> / {num(b.pages)}</span>}
                      </span>
                    </div>
                    <div className="mt-auto flex gap-2 pt-2">
                      {QUICK.map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => quick(b, e, n)}
                          aria-label={t(`Add ${n} ${n === 1 ? "page" : "pages"} to ${b.titleAlt}`, `${b.title}: আরও ${num(n)} পৃষ্ঠা`)}
                          className="inline-flex h-9 min-w-11 items-center justify-center rounded-full bg-on-forest px-3 text-sm font-semibold tabular-nums text-forest transition hover:brightness-95 active:scale-95 motion-reduce:active:scale-100"
                        >
                          +{num(n)}
                        </button>
                      ))}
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
          </Rail>
        )}
      </section>


      <div className="mt-8">
        <Tabs
          label={t("Your books", "আপনার বই")}
          value={tab}
          onChange={changeTab}
          tabs={[
            { id: "read", label: <TabLabel text={t("Read", "পড়েছি")} n={num(read.length)} /> },
            { id: "list", label: <TabLabel text={t("Reading list", "পড়ার তালিকা")} n={num(list.length)} /> },
            { id: "dnf", label: <TabLabel text={t("Not finished", "অসমাপ্ত")} n={num(dnf.length)} /> },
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

        {tab === "dnf" &&
          (dnf.length === 0 ? (
            <EmptyState compact icon={BookX} title={t("Nothing left unfinished", "অসমাপ্ত কোনো বই নেই")} />
          ) : (
            <ul className="grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-5">
              {dnf.map(({ id, e, b }) => (
                <li key={id} className="flex min-w-0 flex-col">
                  <Link href={bookHref(id)} className="block rounded-md opacity-80 transition-opacity hover:opacity-100">
                    <BookCover book={b} size="sm" fill />
                  </Link>
                  <p className="mt-1.5 truncate text-sm font-medium">{b.title}</p>
                  {b.pages > 0 && e.page > 0 && (
                    <p className="text-xs tabular-nums text-ink-soft">
                      {t("p.", "পৃ.")} {num(e.page)} / {num(b.pages)}
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      resumeReading(id);
                      toast(t("Reading now", "এখন পড়ছেন"), "success");
                    }}
                    className="mt-1.5 inline-flex h-9 items-center justify-center gap-1 rounded-full bg-forest-soft px-2 text-xs font-semibold text-forest transition hover:brightness-95"
                  >
                    <Play size={12} fill="currentColor" aria-hidden /> {t("Resume", "আবার পড়ুন")}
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
