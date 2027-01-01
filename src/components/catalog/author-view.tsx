"use client";

import { useNames } from "@/components/names";
import { BadgeCheck, Coins, MessageSquareText, Star } from "lucide-react";
import Link from "@/components/link";
import dynamic from "next/dynamic";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { AuthorBio, AuthorFacts, AuthorPhoto, useAwardLine } from "@/components/catalog/author-profile";
import { EntityView } from "@/components/catalog/entity-view";
import { FamousPieces } from "@/components/catalog/piece-ui";
import { Rows, WorkTabList } from "@/components/catalog/work-list";
import { useNum, useT } from "@/components/i18n";
import { OnceOpened } from "@/components/once-opened";
import { useAgo } from "@/components/social/community-format";
import { AuthorFollowButton, AuthorPostList } from "@/components/social/author-posts";
import { WriterPieces } from "@/components/social/writing";
import { useLibrary } from "@/components/library-store";
import { Stars } from "@/components/stars";
import { Accordion, Button, Card, EmptyState } from "@/components/ui";
import type { CatalogFilters } from "@/lib/catalog-params";
import { bookHref } from "@/lib/links";
import { mockAuthorFor } from "@/lib/mock/catalog-map";
import { AutoMore } from "@/components/auto-more";
import { usePaged } from "@/components/social/paged-store";
import { nameOf } from "@/components/social/readers-store";
import { logsOf } from "@/components/social/use-items";
import { getBook } from "@/lib/mock-data";
import { authorRating, getAuthorEntry } from "@/lib/mock/author-entries";
import { type PostList, UUID_RE } from "@/lib/reader-data";
import type { PieceRef, Person, SeriesHit, WorkHit, WorkPage } from "@/server/catalog/db";

const TipSheet = dynamic(() => import("@/components/catalog/tip-sheet").then((m) => m.TipSheet), { ssr: false });

/**
 * /author/<slug>: the catalog person (names, life, all works) plus the Boi-O layer: reviews of
 * their books, follow, what they posted and, for a demo profile, tip.
 */
export function AuthorView({
  person,
  filters,
  list,
  appearsIn,
  study,
  pieces = [],
  verified,
  sets,
  posts,
  ownPieces,
  followers = 0,
  about = [],
}: {
  person: Person;
  filters: CatalogFilters;
  list: WorkPage;
  /** Anthologies they wrote for (docs/catalog/types.md "Anthologies"): their own tab, not in Books. */
  appearsIn?: { filters: CatalogFilters; list: WorkPage };
  /** Their study books (docs/catalog/types.md "Book types"), counted apart from the list. */
  study?: { filters: CatalogFilters; list: WorkPage };
  /** Their famous poems and stories with a page of their own (catalog.piece). */
  pieces?: PieceRef[];
  /** Claimed and verified (catalog.owner). */
  verified?: boolean;
  /** Their sets, one card each; the volumes are out of `hits`. */
  sets?: SeriesHit[];
  /** What the page's verified owner posted: notes, excerpts and updates; and their pieces (D-059). */
  posts?: PostList;
  ownPieces?: PostList;
  followers?: number;
  /** Books by others about them. */
  about?: WorkHit[];
}) {
  const t = useT();
  const n = useNum();
  const ago = useAgo();
  const { logs } = useLibrary();
  const [tip, setTip] = useState(false);
  const awards = useAwardLine(person, 3);
  const hasFacts = !!(person.profile?.born || person.profile?.died || person.profile?.awards?.length || person.profile?.notable?.length || person.genres?.length || person.profile?.genres?.length);
  const hasBio = !!(person.bio_bn || person.bio_en);

  const mockId = mockAuthorFor(person.id);
  const entry = mockId ? getAuthorEntry(mockId) : undefined;
  const pro = entry?.profile;
  const [name] = useNames().person(person);
  const nameAlt = person.name_rom ?? name;
  const rating = entry ? authorRating(entry) : { avg: 0, count: 0 };

  // Reviews of the books this page lists.
  const workIds = new Set([...list.hits.map((h) => h.work_id), ...(entry?.bookIds ?? [])]);
  const others = usePaged(`/api/browse?kind=reviews&sort=recent&books=${[...workIds].filter((x) => UUID_RE.test(x)).slice(0, 60).join()}`);
  const reviews = [
    ...logs.filter((l) => l.review && workIds.has(l.bookId)).map((l) => ({ ...l, handle: "me", ago: l.date, rating: l.rating, spoiler: false })),
    ...logsOf(others.items),
  ];

  const reviewsTab = (
    <>
      {reviews.length === 0 && others.ready ? (
        <EmptyState compact icon={MessageSquareText} title={t("No reviews yet", "এখনো রিভিউ নেই")} />
      ) : (
        <ul className="divide-y divide-line">
          {reviews.map((r) => {
            const b = getBook(r.bookId);
            const who = r.handle === "me" ? t("You", "আপনি") : nameOf(r.handle);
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
                      {who}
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
      {(others.next || others.failed) && <AutoMore onMore={others.ready ? others.more : others.retry} busy={others.busy} failed={others.failed} />}
    </>
  );

  const tabs = [
    ...(ownPieces?.posts.length ? [{ id: "pieces", label: t("Pieces", "রচনা"), content: <WriterPieces by={person.id} /> }] : []),
    ...(posts?.posts.length ? [{ id: "posts", label: t("Posts", "পোস্ট"), content: <AuthorPostList personId={person.id} initial={posts} /> }] : []),
    ...(about.length ? [{ id: "about", label: t("About them", "তাঁকে নিয়ে"), content: <Rows hits={about} /> }] : []),
    ...(appearsIn?.list.hits.length
      ? [
          {
            id: "appears",
            label: t("Appears in", "যে সংকলনে আছে"),
            content: <WorkTabList first={appearsIn.list} filters={appearsIn.filters} />,
          },
        ]
      : []),
    ...(study ? [{ id: "study", label: t("Study", "পড়াশোনা"), content: <WorkTabList first={study.list} filters={study.filters} /> }] : []),
    { id: "reviews", label: t("Reviews", "রিভিউ"), content: reviewsTab },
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
      {(rating.count > 0 || followers > 0) && (
        <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
          {rating.count > 0 && (
            <span className="inline-flex items-center gap-1">
              <Star size={14} className="text-gold" fill="currentColor" strokeWidth={0} aria-hidden /> {n(rating.avg)}{" "}
              {t("readers’ avg", "পাঠকদের গড়")}
            </span>
          )}
          {followers > 0 && (
            <span>
              {n(followers)} {t(followers === 1 ? "follower" : "followers", "ফলোয়ার")}
            </span>
          )}
        </p>
      )}
      <div className="mt-4 flex gap-3">
        <AuthorFollowButton personId={person.id} name={name} nameEn={nameAlt} size="md" className="flex-1" />
        {pro && (
          <Button variant="outline" onClick={() => setTip(true)}>
            <Coins size={18} aria-hidden /> {t("Tip", "টিপ")}
          </Button>
        )}
      </div>
      {pro && (
        <OnceOpened open={tip}>
          <TipSheet open={tip} onClose={() => setTip(false)} personId={person.id} name={name} />
        </OnceOpened>
      )}
    </>
  );

  return (
    <EntityView
      kind="author"
      person={person}
      filters={filters}
      list={list}
      sets={sets}
      layer={{
        avatar: person.profile?.photo ? <AuthorPhoto person={person} size={144} portrait /> : undefined,
        badge: verified && <BadgeCheck size={20} className="shrink-0 text-forest" role="img" aria-label={t("Verified author", "যাচাই করা লেখক")} />,
        extra,
        tabs,
      }}
    />
  );
}
