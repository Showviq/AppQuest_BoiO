"use client";

import { BadgeCheck, BookX, CalendarClock, Coins, MessageSquareText, Star } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { Kalka } from "@/components/kantha/motifs";
import { Sheet } from "@/components/sheet";
import { useAgo } from "@/components/social/community-format";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, BackButton, Badge, Button, Card, EmptyState, Stat, Tabs } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { popularReviews } from "@/lib/mock/logs";
import { getPerson } from "@/lib/mock/people";
import { authorRating, getAuthorEntry } from "@/lib/search";
import { useTerm } from "@/lib/i18n-terms";

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));
type Tab = "books" | "reviews" | "upcoming" | "posts";
const isBook = (b: Book | undefined): b is Book => Boolean(b);
const monthsBn: Record<string, string> = {
  Jan: "জানুয়ারি", Feb: "ফেব্রুয়ারি", Mar: "মার্চ", Apr: "এপ্রিল", May: "মে", Jun: "জুন",
  Jul: "জুলাই", Aug: "আগস্ট", Sep: "সেপ্টেম্বর", Oct: "অক্টোবর", Nov: "নভেম্বর", Dec: "ডিসেম্বর",
};

export default function AuthorPage() {
  const { id } = useParams<{ id: string }>();
  const a = getAuthorEntry(id);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const ago = useAgo();
  const toast = useToast();
  // "1948 · Netrokona" / "Feb 2027" are mock display strings; localise their parts.
  const born = (s: string) => s.split(" · ").map((x) => (/^\d+$/.test(x) ? n(x) : term(x))).join(" · ");
  const when = (s: string) => t(s, n(s.replace(/^[A-Z][a-z]{2}/, (m) => monthsBn[m] ?? m)));
  const [following, setFollowing] = useState(false);
  const [tab, setTab] = useState<Tab>("books");
  const [tip, setTip] = useState(false);
  if (!a) notFound();

  const pro = a.profile;
  const bookList = a.bookIds.map(getBook).filter(isBook);
  const rating = authorRating(a);
  const reviews = popularReviews.filter((r) => a.bookIds.includes(r.bookId));
  const tabs = [
    { id: "books" as const, label: t("Books", "বই") },
    { id: "reviews" as const, label: t("Reviews", "রিভিউ") },
    ...(pro ? [{ id: "upcoming" as const, label: t("Upcoming", "আসছে") }, { id: "posts" as const, label: t("Updates", "আপডেট") }] : []),
  ];

  return (
    <>
      <BackButton />

      <div className="relative flex items-center gap-4 overflow-hidden">
        <Kalka className="pointer-events-none absolute -right-2 top-0 h-24 w-18 text-rose opacity-15" />
        <Avatar name={a.nameAlt} size="lg" />
        <div className="relative min-w-0">
          <h1 className="flex flex-wrap items-center gap-1.5 break-words font-serif text-2xl leading-tight">
            {a.name}
            {pro && <BadgeCheck size={20} className="shrink-0 text-forest" role="img" aria-label={t("Verified author", "যাচাই করা লেখক")} />}
          </h1>
          <p className="text-ink-soft">{a.nameAlt}</p>
          {pro && <p className="text-sm text-ink-soft">{born(pro.born)}</p>}
        </div>
      </div>

      <Card className="mt-5 grid grid-cols-3 divide-x divide-line py-4">
        <Stat value={n(bookList.length)} label={t("Books", "বই")} />
        <Stat
          value={
            <span className="inline-flex items-center gap-1">
              <Star size={16} className="text-gold" fill="currentColor" strokeWidth={0} aria-hidden /> {n(rating.avg)}
            </span>
          }
          label={t("Readers’ avg", "পাঠকদের গড়")}
        />
        <Stat value={n(fmt(pro ? pro.followers + (following ? 1 : 0) : rating.count))} label={pro ? t("Followers", "ফলোয়ার") : t("Ratings", "রেটিং")} />
      </Card>

      {pro && (
        <>
          <div className="mt-4 grid grid-cols-[1fr_auto] gap-3">
            <Button
              variant={following ? "outline" : "primary"}
              aria-pressed={following}
              onClick={() => {
                setFollowing(!following);
                toast(following ? t("Unfollowed", "আনফলো করা হলো") : t(`Following ${a.nameAlt}`, `${a.name}-কে ফলো করছেন`), following ? "info" : "success");
              }}
            >
              {following ? t("Following", "ফলো করছেন") : t("Follow", "ফলো")}
            </Button>
            <Button variant="outline" onClick={() => setTip(true)}>
              <Coins size={18} aria-hidden /> {t("Tip", "টিপ")}
            </Button>
          </div>
          <Card className="mt-4 px-4">
            <Accordion title={t("Official bio", "পরিচিতি")}>
              <p>{pro.bio}</p>
            </Accordion>
          </Card>
        </>
      )}

      <div className="mt-6">
        <Tabs tabs={tabs} value={tab} onChange={setTab} label={t("Author", "লেখক")} />
      </div>

      {tab === "books" &&
        (bookList.length === 0 ? (
          <EmptyState compact icon={BookX} title={t("No books yet", "এখনো কোনো বই নেই")} />
        ) : (
          <ul className="grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
            {bookList.map((b) => (
              <li key={b.id}>
                <Link href={`/book/${b.id}`} className="group block rounded-lg">
                  <BookCover book={b} fill />
                  <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
                  <p className="text-xs tabular-nums text-ink-soft">{n(b.year)}</p>
                  <Stars value={b.rating} size={11} />
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === "reviews" &&
        (reviews.length === 0 ? (
          <EmptyState compact icon={MessageSquareText} title={t("No reviews yet", "এখনো রিভিউ নেই")} />
        ) : (
          <ul className="divide-y divide-line">
            {reviews.map((r) => {
              const b = getBook(r.bookId);
              const who = getPerson(r.handle);
              return (
                <li key={r.id} className="flex gap-3 py-4">
                  {b && (
                    <Link href={`/book/${b.id}`} className="shrink-0">
                      <BookCover book={b} size="sm" />
                    </Link>
                  )}
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      <Link href={`/u/${r.handle}`} className="font-medium hover:text-forest">
                        {who?.name ?? r.handle}
                      </Link>
                      {r.rating && <Stars value={r.rating} size={12} />}
                      <span className="text-ink-soft">· {ago(r.ago)}</span>
                    </p>
                    {b && <p className="font-serif text-sm text-ink-soft">{b.title}</p>}
                    <p className={`mt-1 text-body leading-relaxed ${r.spoiler ? "blur-sm hover:blur-none" : ""}`}>{r.review}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}

      {tab === "upcoming" && pro && (pro.upcoming.length === 0 ? (
        <EmptyState compact icon={CalendarClock} title={t("Nothing announced", "কিছু ঘোষণা হয়নি")} />
      ) : (
        <ol className="relative ml-3 mt-2 border-l-2 border-line">
          {pro.upcoming.map((u) => (
            <li key={u.title} className="mb-6 ml-5">
              <span className="absolute -left-[9px] mt-1 size-4 rounded-full border-2 border-surface bg-gold" aria-hidden />
              <p className="flex items-center gap-1 text-sm font-semibold text-forest">
                <CalendarClock size={14} aria-hidden /> {when(u.date)}
              </p>
              <p className="font-medium">{u.title}</p>
              <p className="text-sm text-ink-soft">{term(u.note)}</p>
            </li>
          ))}
        </ol>
      ))}

      {tab === "posts" && pro && (pro.posts.length === 0 ? (
        <EmptyState compact icon={MessageSquareText} title={t("No updates yet", "এখনো আপডেট নেই")} />
      ) : (
        <ul className="divide-y divide-line">
          {pro.posts.map((p) => (
            <li key={p.text} className="py-4">
              <p className="flex flex-wrap items-center gap-1 text-sm font-medium">
                {a.nameAlt} <BadgeCheck size={14} className="text-forest" aria-hidden /> <span className="font-normal text-ink-soft">· {ago(p.ago)}</span>
              </p>
              <p className="mt-1 text-body leading-relaxed">{p.text}</p>
            </li>
          ))}
        </ul>
      ))}

      {pro && (
        <Sheet open={tip} onClose={() => setTip(false)} title={t(`Tip ${a.nameAlt}`, `${a.name}-কে টিপ`)}>
          <div className="grid grid-cols-3 gap-3">
            {[2, 5, 10].map((v) => (
              <button key={v} disabled className="h-14 cursor-not-allowed rounded-2xl border border-dashed border-line-strong/60 text-lg font-semibold text-ink-soft">
                ৳{n(v)}
              </button>
            ))}
          </div>
          <p className="mt-4 flex justify-center">
            <Badge tone="gold">{t("Soon", "শীঘ্রই")}</Badge>
          </p>
        </Sheet>
      )}
    </>
  );
}
