"use client";

import { BookOpen, Highlighter, Library, Lock, MapPin, Star, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { TheirCharacters } from "@/components/characters/rows";
import { useNum, useT } from "@/components/i18n";
import { Tara } from "@/components/kantha/motifs";
import { useAgo } from "@/components/log/review-card";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { OwnedSection, ShelfGrid } from "@/components/profile/bookshelf";
import { isFinish } from "@/lib/reading";
import { DiaryList } from "@/components/profile/diary-list";
import { TasteCompare } from "@/components/profile/taste-compare";
import { TheirUndatedBooks } from "@/components/profile/undated-books";
import { Sheet } from "@/components/sheet";
import { ProfileMenu } from "@/components/social/block-button";
import { FollowButton } from "@/components/social/follow-button";
import { WriterPieces } from "@/components/social/writing";
import { ReviewCard } from "@/components/social/log-items";
import { usePosts } from "@/components/social/posts-store";
import { useSocial } from "@/components/social/social-store";
import { Avatar, BackButton, Badge, EmptyState, SkeletonList, Tabs } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { getBook } from "@/lib/mock-data";
import { ShelfRow } from "@/components/library/shelf-tile";
import { getPerson, logsBy, shelvesBy, useReaders } from "@/components/social/readers-store";
import { useMe } from "@/components/me-store";
import { useVisibleHighlights } from "@/components/highlights/highlights-store";
import { bookHref } from "@/lib/links";
import { groupNum } from "@/lib/dates";

type Tab = "writing" | "diary" | "reviews" | "highlights" | "shelves";
const head = "mb-3 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

export default function PublicProfile() {
  const { handle } = useParams<{ handle: string }>();
  const router = useRouter();
  const t = useT();
  const num = useNum();
  const social = useSocial();
  const othersHighlights = useVisibleHighlights().others;
  const [tab, setTab] = useState<Tab>("diary");
  const term = useTerm();
  const agoText = useAgo();
  const [list, setList] = useState<"followers" | "following" | null>(null);
  const [ownedOpen, setOwnedOpen] = useState(false);
  const readers = useReaders();
  const me = useMe();
  const p = getPerson(handle);
  const writes = usePosts(`by=${encodeURIComponent(p?.handle ?? "-")}&kind=piece`).posts.length > 0;
  const isMe = handle === "me" || (!!me?.handle && decodeURIComponent(handle).toLowerCase() === me.handle);

  // Your own profile lives at /profile.
  useEffect(() => {
    if (isMe) router.replace("/profile");
  }, [isMe, router]);

  if (isMe) return null;
  if (!readers.ready)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <SkeletonList rows={4} />
      </div>
    );
  if (!p) notFound();

  const st = social.stateOf(p.handle);
  const locked = !!p.private && st !== "following";
  const followerCount = p.followers.filter((h) => h !== "me").length + (st === "following" ? 1 : 0);
  const mutuals = p.followers.filter((h) => h !== "me" && social.follows[h] === "following").map((h) => getPerson(h)?.name ?? h);

  // Read = their logs first (with ratings), then the rest of their public shelf.
  const logs = logsBy(p.handle);
  const diary = logs.filter((l) => isFinish(l) && l.date).map((l) => ({ id: l.id, bookId: l.bookId, date: l.date, rating: l.rating, review: Boolean(l.review), reread: l.reread, href: l.review ? `/review/${l.id}` : bookHref(l.bookId) }));
  // Public only; a private account shows nothing until I am an approved follower (locked).
  const theirHighlights = othersHighlights.filter((h) => h.handle === p.handle && h.visibility === "public");
  const reviews = logs.filter((r) => r.review);
  const extraReviews = p.reviews.filter((r) => !reviews.some((x) => x.bookId === r.bookId));
  const shelves = shelvesBy(p.handle);
  const reviewCount = reviews.length + extraReviews.length;

  const count = (n: number, label: string, which?: "followers" | "following") => {
    const inner = (
      <>
        <span className="block text-xl font-semibold tabular-nums">{num(groupNum(n))}</span>
        <span className="block text-2xs text-ink-soft">{label}</span>
      </>
    );
    return which && !locked ? (
      <button type="button" onClick={() => setList(which)} className="min-h-11 rounded-xl px-3 py-1 text-center hover:bg-surface-2">
        {inner}
      </button>
    ) : (
      <div className="px-3 py-1 text-center">{inner}</div>
    );
  };

  return (
    <>
      <BackButton />

      <header className="flex flex-col items-center pt-2 text-center">
        <span className="block rounded-full shadow-lg ring-4 ring-bg">
          <Avatar name={p.name} size="lg" />
        </span>
        <h1 className="mt-3 break-words font-display text-2xl font-semibold tracking-tight">{p.name}</h1>
        <p className="flex items-center gap-2 text-sm text-ink-soft">
          @{p.handle}
          {p.demo && <Badge>{t("Demo", "ডেমো")}</Badge>}
          {p.private && (
            <Badge>
              <Lock size={12} aria-hidden /> {t("Private", "প্রাইভেট")}
            </Badge>
          )}
        </p>
        {!locked && p.bio && <p className="mt-2 max-w-sm break-words">{p.bio}</p>}
        {!locked && p.location && (
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
            <MapPin size={14} aria-hidden /> {term(p.location)}
          </p>
        )}

        <div className="mt-4 flex justify-center gap-2">
          {count(p.stats.books, t("Read", "পড়া"))}
          {count(followerCount, t("Followers", "ফলোয়ার"), "followers")}
          {count(p.following.length, t("Following", "ফলো করছেন"), "following")}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <FollowButton handle={p.handle} size="md" className="min-w-40" />
          <ProfileMenu handle={p.handle} name={p.name} />
        </div>
        {mutuals.length > 0 && (
          <p className="mt-2 text-sm text-ink-soft">
            {t("Followed by", "ফলো করেন")} {mutuals.slice(0, 2).join(", ")}
            {mutuals.length > 2 && ` + ${num(mutuals.length - 2)} ${t("more", "জন")}`}
          </p>
        )}
      </header>

      {locked ? (
        <section className="stitch relative mt-8 flex flex-col items-center gap-3 overflow-hidden rounded-2xl border border-line bg-surface px-6 py-10 text-center shadow-xs">
          <Tara className="pointer-events-none absolute -right-6 -top-6 size-28 text-marigold opacity-15" />
          <span className="grid size-14 place-items-center rounded-full bg-forest-soft text-forest">
            <Lock size={24} aria-hidden />
          </span>
          <h2 className="font-display text-lg font-semibold">{t("This account is private", "এটি একটি প্রাইভেট অ্যাকাউন্ট")}</h2>
          <p className="max-w-xs text-sm text-ink-soft">
            {st === "requested"
              ? `${p.name} ${t("will see your request", "আপনার অনুরোধ দেখবেন")}`
              : t("Follow to see their books and reviews", "বই ও রিভিউ দেখতে ফলো করুন")}
          </p>
        </section>
      ) : (
        <>
          {p.featured.length > 0 && (
            <section className="mt-8">
              <h2 className={head}>{t("Favourite 10", "প্রিয় ১০")}</h2>
              <ol className="grid grid-cols-5 gap-2">
                {p.featured.slice(0, 10).map((id) => {
                  const b = getBook(id);
                  return b ? (
                    <li key={id}>
                      <Link href={bookHref(id)} className="block rounded-md transition-transform duration-200 hover:-translate-y-0.5">
                        <BookCover book={b} size="sm" fill />
                      </Link>
                    </li>
                  ) : null;
                })}
              </ol>
            </section>
          )}

          <TheirCharacters handle={p.handle} name={p.name} />

          <TasteCompare handle={p.handle} />

          <OwnedSection ids={p.owned} onSeeAll={() => setOwnedOpen(true)} />

          <div className="mt-8">
            <Tabs
              label={t("Profile sections", "প্রোফাইল")}
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "diary", label: `${t("Books read", "পড়া বই")} ${num(p.stats.books || diary.length)}` },
                { id: "reviews", label: `${t("Reviews", "রিভিউ")} ${num(reviewCount)}` },
                { id: "highlights", label: `${t("Highlights", "হাইলাইট")} ${num(theirHighlights.length)}` },
                ...(writes ? [{ id: "writing" as const, label: t("Pieces", "রচনা") }] : []),
                { id: "shelves", label: `${t("Shelves", "শেলফ")} ${num(shelves.length)}` },
              ]}
            />
          </div>

          {tab === "diary" &&
            (
              <>
                {diary.length > 0 && <DiaryList items={diary} />}
                <TheirUndatedBooks
                  key={p.handle}
                  handle={p.handle}
                  none={diary.length === 0 && <EmptyState compact icon={BookOpen} title={t("No books read yet", "এখনো কোনো বই পড়া হয়নি")} />}
                />
              </>
            )}

          {tab === "writing" && <WriterPieces by={p.handle} />}

          {tab === "highlights" &&
            (theirHighlights.length === 0 ? (
              <EmptyState compact icon={Highlighter} title={t("No highlights yet", "এখনো কোনো হাইলাইট নেই")} />
            ) : (
              <ul className="flex flex-col gap-4">
                {theirHighlights.map((h) => (
                  <li key={h.id}>
                    <HighlightCard h={h} showWho={false} />
                  </li>
                ))}
              </ul>
            ))}

          {tab === "reviews" &&
            (reviewCount === 0 ? (
              <EmptyState compact icon={Star} title={t("No reviews yet", "এখনো কোনো রিভিউ নেই")} />
            ) : (
              <ul className="flex flex-col gap-2">
                {reviews.map((r) => (
                  <li key={r.id}>
                    <ReviewCard log={r} who={{ handle: p.handle, name: p.name }} ago={agoText(r.ago)} />
                  </li>
                ))}
                {extraReviews.map((r) => (
                  <li key={r.bookId}>
                    <ReviewCard
                      log={{ id: `${p.handle}-${r.bookId}`, bookId: r.bookId, rating: r.rating, review: r.text }}
                      who={{ handle: p.handle, name: p.name }}
                      ago={agoText(r.ago)}
                      href={bookHref(r.bookId)}
                    />
                  </li>
                ))}
              </ul>
            ))}

          {tab === "shelves" &&
            (shelves.length === 0 ? (
              <EmptyState compact icon={Library} title={t("No public shelves", "কোনো পাবলিক শেলফ নেই")} />
            ) : (
              <ul className="flex flex-col gap-3">
                {shelves.map((s) => (
                  <li key={s.id}>
                    <ShelfRow shelf={s} href={`/shelf/${s.id}`} countLabel={`${num(s.bookIds.length)} ${t("books", "বই")}`} />
                  </li>
                ))}
              </ul>
            ))}
        </>
      )}

      <Sheet open={ownedOpen && !locked} onClose={() => setOwnedOpen(false)} title={`${t("Owned", "নিজের কপি")} · ${num(p.owned.length)}`}>
        <ShelfGrid items={p.owned.map((id) => ({ id }))} />
      </Sheet>

      <Sheet
        open={list !== null}
        onClose={() => setList(null)}
        title={list === "followers" ? t("Followers", "ফলোয়ার") : t("Following", "ফলো করছেন")}
      >
        {(() => {
          const handles = (list === "followers" ? p.followers : p.following).filter((h) => h !== "me" && getPerson(h));
          if (handles.length === 0)
            return (
              <EmptyState
                compact
                icon={UsersRound}
                title={list === "followers" ? t("No followers yet", "এখনো কোনো ফলোয়ার নেই") : t("Not following anyone", "কাউকে ফলো করছেন না")}
              />
            );
          return (
            <ul className="-mx-2 flex flex-col gap-1">
              {handles.map((h) => {
                const q = getPerson(h)!;
                return (
                  <li key={h} className="flex items-center gap-2 pr-2">
                    <Link
                      href={`/u/${h}`}
                      onClick={() => setList(null)}
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-xl p-2 transition-colors hover:bg-surface-2"
                    >
                      <Avatar name={q.name} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{q.name}</span>
                        <span className="block truncate text-sm text-ink-soft">@{q.handle}</span>
                      </span>
                    </Link>
                    <FollowButton handle={h} />
                  </li>
                );
              })}
            </ul>
          );
        })()}
      </Sheet>
    </>
  );
}
