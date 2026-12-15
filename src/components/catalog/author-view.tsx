"use client";

import { BadgeCheck, CalendarClock, Coins, Feather, MessageSquareText, Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { AuthorBio, AuthorFacts, AuthorPhoto, useAwardLine } from "@/components/catalog/author-profile";
import { EntityView } from "@/components/catalog/entity-view";
import { FamousPieces } from "@/components/catalog/piece-ui";
import { TipSheet } from "@/components/catalog/tip-sheet";
import { WorkList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { useAgo } from "@/components/social/community-format";
import { AuthorPostCard, useAuthorPosts } from "@/components/social/author-posts";
import { useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Accordion, Button, Card, EmptyState } from "@/components/ui";
import type { CatalogFilters } from "@/lib/catalog-params";
import { useTerm } from "@/lib/i18n-terms";
import { bookHref } from "@/lib/links";
import { mockAuthorFor } from "@/lib/mock/catalog-map";
import { allLogs, getPerson as getReader, useReaders } from "@/components/social/readers-store";
import { getBook } from "@/lib/mock-data";
import { authorRating, getAuthorEntry } from "@/lib/search";
import type { PieceRef, Person, SeriesHit, WorkHit } from "@/server/catalog/db";

const fmt = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));
const monthsBn: Record<string, string> = {
  Jan: "জানুয়ারি", Feb: "ফেব্রুয়ারি", Mar: "মার্চ", Apr: "এপ্রিল", May: "মে", Jun: "জুন",
  Jul: "জুলাই", Aug: "আগস্ট", Sep: "সেপ্টেম্বর", Oct: "অক্টোবর", Nov: "নভেম্বর", Dec: "ডিসেম্বর",
};

/**
 * /author/<slug>: the catalog person (names, life, all works) plus the Boi-O layer: reviews of
 * their books and, for a verified (demo) profile, follow, tip, bio, upcoming books and updates.
 */
export function AuthorView({
  person,
  filters,
  hits,
  hasMore,
  appearsIn,
  pieces = [],
  verified,
  sets,
}: {
  person: Person;
  filters: CatalogFilters;
  hits: WorkHit[];
  hasMore: boolean;
  /** Anthologies they wrote for (catalog/RULES.md "Anthologies"): their own tab, not in Books. */
  appearsIn?: { filters: CatalogFilters; hits: WorkHit[]; hasMore: boolean };
  /** Their famous poems and stories with a page of their own (catalog.piece). */
  pieces?: PieceRef[];
  /** Claimed and verified (catalog.owner). */
  verified?: boolean;
  /** Their sets, one card each; the volumes are out of `hits`. */
  sets?: SeriesHit[];
}) {
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const ago = useAgo();
  const toast = useToast();
  const { logs } = useSocial();
  useReaders();
  const ap = useAuthorPosts();
  const [tip, setTip] = useState(false);
  const awards = useAwardLine(person, 3);
  const hasFacts = !!(person.profile?.born || person.profile?.died || person.profile?.awards?.length || person.profile?.notable?.length || person.genres?.length || person.profile?.genres?.length);
  const hasBio = !!(person.bio_bn || person.bio_en);

  const mockId = mockAuthorFor(person.id);
  const entry = mockId ? getAuthorEntry(mockId) : undefined;
  const pro = entry?.profile;
  const following = !!mockId && ap.following.includes(mockId);
  // Pieces they post (D-059) get their own tab; Posts keeps notes, excerpts and updates.
  const posts = mockId ? ap.all.filter((p) => p.author === mockId && p.kind !== "piece") : [];
  const ownPieces = mockId ? ap.all.filter((p) => p.author === mockId && p.kind === "piece") : [];
  const name = person.name_bn ?? person.name_rom ?? "";
  const nameAlt = person.name_rom ?? name;
  const rating = entry ? authorRating(entry) : { avg: 0, count: 0 };
  // "1948 · Netrokona" / "Feb 2027" are demo display strings; localise their parts.
  const born = (s: string) => s.split(" · ").map((x) => (/^\d+$/.test(x) ? n(x) : term(x))).join(" · ");
  const when = (s: string) => t(s, n(s.replace(/^[A-Z][a-z]{2}/, (m) => monthsBn[m] ?? m)));

  const workIds = new Set([...(entry?.bookIds ?? []), ...hits.map((h) => h.work_id)]);
  const reviews = [
    ...logs.filter((l) => l.review && workIds.has(l.bookId)).map((l) => ({ ...l, handle: "me", ago: l.date, rating: l.rating, spoiler: false })),
    ...allLogs().filter((r) => r.review && workIds.has(r.bookId)),
  ];

  const reviewsTab = (
    <>
      {reviews.length === 0 ? (
        <EmptyState compact icon={MessageSquareText} title={t("No reviews yet", "এখনো রিভিউ নেই")} />
      ) : (
        <ul className="divide-y divide-line">
          {reviews.map((r) => {
            const b = getBook(r.bookId);
            const who = r.handle === "me" ? { name: t("You", "আপনি") } : getReader(r.handle);
            return (
              <li key={r.id} className="flex gap-3 py-4">
                {b && (
                  <Link href={bookHref(b.id)} className="shrink-0">
                    <BookCover book={b} size="sm" />
                  </Link>
                )}
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={r.handle === "me" ? "/profile" : `/u/${r.handle}`} className="font-medium hover:text-forest">
                      {who?.name ?? r.handle}
                    </Link>
                    {r.rating && <Stars value={r.rating} size={12} />}
                    {r.handle !== "me" && <span className="text-ink-soft">· {ago(r.ago)}</span>}
                  </p>
                  {b && <p className="font-serif text-sm text-ink-soft">{b.title}</p>}
                  <p className={`mt-1 text-body leading-relaxed ${r.spoiler ? "blur-sm hover:blur-none" : ""}`}>{r.review}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );

  const tabs = [
    ...(appearsIn?.hits.length
      ? [
          {
            id: "appears",
            label: t("Appears in", "যে সংকলনে আছে"),
            content: <WorkList initial={appearsIn.hits} hasMore={appearsIn.hasMore} filters={appearsIn.filters} />,
          },
        ]
      : []),
    { id: "reviews", label: t("Reviews", "রিভিউ"), content: reviewsTab },
    ...(pro
      ? [
          {
            id: "upcoming",
            label: t("Upcoming", "আসছে"),
            content:
              pro.upcoming.length === 0 ? (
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
              ),
          },
          {
            id: "pieces",
            label: t("Pieces", "রচনা"),
            content:
              ownPieces.length === 0 ? (
                <EmptyState compact icon={Feather} title={t("No pieces yet", "এখনো কোনো রচনা নেই")} />
              ) : (
                <>
                  <ul className="flex flex-col gap-3">
                    {ownPieces.map((p) => (
                      <li key={p.id}>
                        <AuthorPostCard post={p} showAuthor={false} />
                      </li>
                    ))}
                  </ul>
                  <Link href={`/pieces?by=${encodeURIComponent(mockId ?? "")}`} className="mt-3 inline-block text-sm font-medium text-forest hover:underline">
                    {t("In Community", "কমিউনিটিতে")}
                  </Link>
                </>
              ),
          },
          {
            id: "posts",
            label: t("Posts", "পোস্ট"),
            content:
              posts.length === 0 ? (
                <EmptyState compact icon={MessageSquareText} title={t("No posts yet", "এখনো কোনো পোস্ট নেই")} />
              ) : (
                <ul className="flex flex-col gap-3">
                  {posts.map((p) => (
                    <li key={p.id}>
                      <AuthorPostCard post={p} showAuthor={false} />
                    </li>
                  ))}
                </ul>
              ),
          },
        ]
      : []),
  ];

  const extra = (
    <>
      {(hasBio || hasFacts) && (
        <Card className="mt-4 px-4 pt-4">
          {awards && <p className="mb-2 text-xs text-ink-soft">{awards}</p>}
          <AuthorBio person={person} className={hasFacts ? "pb-2" : "pb-4"} />
          {hasFacts && (
            <Accordion title={t("Facts", "তথ্য")} defaultOpen={!hasBio}>
              <AuthorFacts person={person} />
            </Accordion>
          )}
        </Card>
      )}
      <FamousPieces pieces={pieces} author={person} />
      {(rating.count > 0 || pro) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
          {rating.count > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star size={14} className="text-gold" fill="currentColor" strokeWidth={0} aria-hidden /> {n(rating.avg)}{" "}
              {t("readers’ avg", "পাঠকদের গড়")}
            </span>
          )}
          {pro && (
            <span>
              {n(fmt(pro.followers))} {t("followers", "ফলোয়ার")}
            </span>
          )}
          {pro && <span>{born(pro.born)}</span>}
        </p>
      )}
      {pro && (
        <>
          <div className="mt-4 grid grid-cols-[1fr_auto] gap-3">
            <Button
              variant={following ? "outline" : "primary"}
              aria-pressed={following}
              onClick={() => {
                if (mockId) ap.toggleFollow(mockId);
                toast(following ? t("Unfollowed", "আনফলো করা হলো") : t(`Following ${nameAlt}`, `${name}-কে ফলো করছেন`), following ? "info" : "success");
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
          <TipSheet open={tip} onClose={() => setTip(false)} personId={person.id} name={t(nameAlt, name)} />
        </>
      )}
    </>
  );

  return (
    <EntityView
      kind="author"
      person={person}
      filters={filters}
      hits={hits}
      hasMore={hasMore}
      sets={sets}
      layer={{
        avatar: person.profile?.photo ? <AuthorPhoto person={person} size={80} /> : undefined,
        badge: (pro || verified) && <BadgeCheck size={20} className="shrink-0 text-forest" role="img" aria-label={t("Verified author", "যাচাই করা লেখক")} />,
        extra,
        tabs,
      }}
    />
  );
}
