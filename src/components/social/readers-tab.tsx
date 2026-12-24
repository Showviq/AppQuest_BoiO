"use client";

// Community > Readers (D-079): reasons to follow someone, not a plain list. The server decides who may be
// here and drops a section with too few readers (lib/reader-match.ts). Search looks through every reader.

import { BookOpen, ChevronRight, Heart, Library, LogIn, Search, SearchX, UsersRound } from "lucide-react";
import Link from "next/link";
import { useDeferredValue, useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ensureBooks } from "@/components/book-loader";
import { useNum, useT } from "@/components/i18n";
import { useMe } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { ReaderRow, ReaderTile } from "@/components/social/reader-row";
import { useRead } from "@/components/social/use-read";
import { EmptyState, ErrorState, Rail, Skeleton, SkeletonList, buttonClass, searchField } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { FIND_MIN, type ReaderCard, type ReaderMatches } from "@/lib/reader-match";

type Section = { id: keyof ReaderMatches; title: string; list: { r: ReaderCard; tile: React.ReactNode; row: React.ReactNode }[] };
const RAIL = 10;

export function ReadersTab() {
  const t = useT();
  const [q, setQ] = useState("");
  const asked = useDeferredValue(q.trim());
  return (
    <>
      <div className="relative mb-6">
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={t("Name or @handle", "নাম বা @হ্যান্ডেল")}
          aria-label={t("Find a reader", "পাঠক খুঁজুন")}
          enterKeyHint="search"
          className={searchField}
        />
      </div>
      {[...asked.replace(/^@/, "")].length >= FIND_MIN ? <Found q={asked} /> : <Sections />}
    </>
  );
}

function Found({ q }: { q: string }) {
  const t = useT();
  const [settled, setSettled] = useState(q);
  useEffect(() => {
    const id = setTimeout(() => setSettled(q), 250);
    return () => clearTimeout(id);
  }, [q]);
  const { data, failed, retry } = useRead<{ readers: ReaderCard[] }>(`/api/readers/find?q=${encodeURIComponent(settled)}`);
  if (failed) return <ErrorState onRetry={retry} />;
  if (!data) return <SkeletonList rows={4} />;
  if (!data.readers.length) return <EmptyState icon={SearchX} title={t("No readers found", "কোনো পাঠক পাওয়া যায়নি")} />;
  return (
    <ul className="divide-y divide-line">
      {data.readers.map((r) => (
        <li key={r.handle}>
          <ReaderRow r={r} />
        </li>
      ))}
    </ul>
  );
}

function Sections() {
  const t = useT();
  const num = useNum();
  const me = useMe();
  const { data, failed, retry } = useRead<ReaderMatches>("/api/readers/match");
  const [open, setOpen] = useState<Section["id"] | null>(null);
  const [, redraw] = useState(0);

  // Titles and covers of the books both of us are reading.
  useEffect(() => {
    if (!data) return;
    let gone = false;
    void ensureBooks(data.reading.map((r) => r.bookId)).then((added) => added && !gone && redraw((n) => n + 1));
    return () => {
      gone = true;
    };
  }, [data]);

  if (failed) return <ErrorState onRetry={retry} />;
  if (!data || me === undefined)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="flex flex-col gap-8">
        {[0, 1].map((i) => (
          <div key={i}>
            <Skeleton className="mb-3 h-6 w-40" />
            <div className="flex gap-3 overflow-hidden">
              {[0, 1, 2].map((j) => (
                <Skeleton key={j} className="h-44 w-40 shrink-0 rounded-2xl" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );

  const title = (id: string) => getBook(id)?.title;
  const sections: Section[] = [
    {
      id: "similar",
      title: t("Similar taste", "রুচি মেলে যাঁদের সঙ্গে"),
      list: data.similar.map((r) => {
        const common = t(`${num(r.common)} books in common`, `${num(r.common)}টি বই মিলেছে`);
        const alike = r.alike && t("similar ratings", "রেটিংও কাছাকাছি");
        return {
          r,
          tile: (
            <>
              <span className="font-medium text-ink">{common}</span>
              {alike && <span>{alike}</span>}
            </>
          ),
          row: [common, alike].filter(Boolean).join(" · "),
        };
      }),
    },
    {
      id: "reading",
      title: t("Reading the same book now", "একই বই এখন পড়ছেন"),
      list: data.reading.map((r) => {
        const b = getBook(r.bookId);
        return {
          r,
          tile: b && (
            <span className="flex w-full items-center gap-2 text-left">
              <span className="w-8 shrink-0">
                <BookCover book={b} size="sm" fill />
              </span>
              <span className="line-clamp-2 min-w-0 font-serif text-sm leading-tight text-ink">{b.title}</span>
            </span>
          ),
          row: b && (
            <span className="flex items-center gap-1.5">
              <BookOpen size={14} className="shrink-0" aria-hidden /> <span className="truncate">{title(r.bookId)}</span>
            </span>
          ),
        };
      }),
    },
    {
      id: "favourites",
      title: t("Read your favourites", "আপনার প্রিয় বই যাঁরা পড়েছেন"),
      list: data.favourites.map((r) => {
        const n = r.bookIds.length;
        const why = t(`${num(n)} of your favourites`, `আপনার ${num(n)}টি প্রিয় বই`);
        return { r, tile: why, row: why };
      }),
    },
    {
      id: "popular",
      title: t("Popular reviewers", "জনপ্রিয় রিভিউয়ার"),
      list: data.popular.map((r) => {
        const why = (
          <span className="inline-flex items-center gap-1">
            {t(`${num(r.reviews)} ${r.reviews === 1 ? "review" : "reviews"}`, `${num(r.reviews)}টি রিভিউ`)} · <Heart size={12} aria-hidden /> {num(r.hearts)}
            <span className="sr-only">{t("hearts", "ভালোবাসা")}</span>
          </span>
        );
        return { r, tile: why, row: why };
      }),
    },
  ];
  const shown = sections.filter((s) => s.list.length > 0);
  const sheet = shown.find((s) => s.id === open);
  const matched = shown.some((s) => s.id !== "popular");

  return (
    <div className="flex flex-col gap-8">
      {me === undefined ? null : me === null ? (
        <div className="stitch flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-forest px-5 py-4 text-on-forest shadow-sm">
          <p className="font-display text-lg font-bold">{t("Find readers like you", "আপনার মতো পাঠক খুঁজে নিন")}</p>
          <Link
            href={`/login?next=${encodeURIComponent("/community?tab=readers")}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-on-forest px-5 font-semibold text-forest shadow-sm transition hover:brightness-95"
          >
            <LogIn size={18} aria-hidden /> {t("Sign in", "সাইন ইন")}
          </Link>
        </div>
      ) : (
        !matched && (
          <EmptyState
            compact
            icon={Library}
            title={t("Add books you've read to find readers like you", "পড়া বই যোগ করুন, আপনার মতো পাঠক খুঁজে দেব")}
            action={
              <Link href="/discover" className={buttonClass("primary", "sm")}>
                {t("Discover", "খুঁজে দেখুন")}
              </Link>
            }
          />
        )
      )}

      {me && !shown.length && <EmptyState compact icon={UsersRound} title={t("No readers to suggest yet", "এখনো দেখানোর মতো পাঠক নেই")} />}

      {shown.map((s) => (
        <section key={s.id} aria-labelledby={`readers-${s.id}`}>
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 id={`readers-${s.id}`} className="min-w-0 font-display text-lg font-semibold leading-tight tracking-tight">
              {s.title}
            </h2>
            <button
              type="button"
              onClick={() => setOpen(s.id)}
              aria-haspopup="dialog"
              className="-mr-2 inline-flex h-9 shrink-0 items-center gap-0.5 rounded-full px-3 text-sm font-medium text-forest transition-colors hover:bg-forest-soft"
            >
              {t("All", "সব")} <ChevronRight size={14} aria-hidden />
            </button>
          </div>
          <Rail className="gap-3" label={s.title}>
            {s.list.slice(0, RAIL).map((x) => (
              <li key={x.r.handle} className="shrink-0">
                <ReaderTile r={x.r} why={x.tile} />
              </li>
            ))}
          </Rail>
        </section>
      ))}

      <Sheet open={!!sheet} onClose={() => setOpen(null)} title={sheet?.title ?? ""}>
        <ul className="divide-y divide-line">
          {sheet?.list.map((x) => (
            <li key={x.r.handle}>
              <ReaderRow r={x.r} why={x.row} onOpen={() => setOpen(null)} />
            </li>
          ))}
        </ul>
      </Sheet>
    </div>
  );
}
