"use client";

import { CoverMenu } from "@/components/covers/cover-menu";
import { BookOpen, Highlighter, Library, Lock, MapPin, Star } from "lucide-react";
import Link from "@/components/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { TheirCharacters } from "@/components/characters/rows";
import { useNum, useT } from "@/components/i18n";
import { Tara } from "@/components/kantha/motifs";
import { AutoMore, SkeletonCards } from "@/components/auto-more";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { OwnedSection, ShelfGrid } from "@/components/profile/bookshelf";
import { DiaryList } from "@/components/profile/diary-list";
import { TasteCompare } from "@/components/profile/taste-compare";
import { TheirUndatedBooks } from "@/components/profile/undated-books";
import { Sheet } from "@/components/sheet";
import { ProfileMenu } from "@/components/social/block-button";
import { FollowButton } from "@/components/social/follow-button";
import { usePaged } from "@/components/social/paged-store";
import { PeopleList } from "@/components/social/people-list";
import { WriterPieces } from "@/components/social/writing";
import { ReviewCard } from "@/components/social/log-items";
import { usePosts } from "@/components/social/posts-store";
import { useSocial } from "@/components/social/social-store";
import { Avatar, BackButton, Badge, Button, EmptyState, SkeletonList, Tabs } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import type { ActivityItem, ProfileList } from "@/lib/activity";
import { getBook, rememberBooks } from "@/lib/mock-data";
import type { ReaderProfile } from "@/lib/reader-data";
import { ShelfRow } from "@/components/library/shelf-tile";
import { rememberPeople } from "@/components/social/readers-store";
import { useRead } from "@/components/social/use-read";
import { useMe } from "@/components/me-store";
import { bookHref } from "@/lib/links";
import { groupNum, shortAgo } from "@/lib/dates";
import { useStableNow } from "@/components/clock";

type Tab = "writing" | "diary" | "reviews" | "highlights" | "shelves";
const arrived = (p: ReaderProfile) => {
  rememberBooks(p.books);
  rememberPeople([p.who]);
};
const head = "mb-3 font-display text-xs font-semibold uppercase tracking-wider text-ink-soft";

export default function PublicProfile() {
  const { handle } = useParams<{ handle: string }>();
  const router = useRouter();
  const t = useT();
  const num = useNum();
  const social = useSocial();
  const [tab, setTab] = useState<Tab>("diary");
  const term = useTerm();
  const [list, setList] = useState<"followers" | "following" | null>(null);
  const [ownedOpen, setOwnedOpen] = useState(false);
  const me = useMe();
  const asked = decodeURIComponent(handle).toLowerCase();
  const isMe = asked === "me" || (!!me?.handle && asked === me.handle);
  const { data, failed, missing, retry } = useRead<ReaderProfile>(isMe ? null : `/api/readers/${encodeURIComponent(asked)}`, arrived);
  const p = data?.who;
  const writes = usePosts(`by=${encodeURIComponent(p?.handle ?? "-")}&kind=piece`).posts.length > 0;
  const st = social.stateOf(asked);
  // They accepted my request while I was here: now there is more to see.
  const opened = st === "following" && data?.open === false;
  useEffect(() => {
    if (opened) retry();
  }, [opened, retry]);

  // Your own profile lives at /profile.
  useEffect(() => {
    if (isMe) router.replace("/profile");
  }, [isMe, router]);

  if (isMe) return null;
  if (missing) notFound();
  if (failed)
    return (
      <Button variant="outline" className="mx-auto mt-14 flex" onClick={retry}>
        {t("Try again", "আবার চেষ্টা করুন")}
      </Button>
    );
  if (!data || !p)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")}>
        <SkeletonList rows={4} />
      </div>
    );
  // Private, and I don't follow them (or have just stopped).
  const locked = !data.open || (!!p.private && social.ready && st !== "following");
  const { featured, owned, counts, mutuals } = data;

  const count = (value: number, label: string, which?: "followers" | "following") => {
    const inner = (
      <>
        <span className="block text-xl font-semibold tabular-nums">{locked ? "–" : num(groupNum(value))}</span>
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
        {!locked && data.bio && <p className="mt-2 max-w-sm break-words">{data.bio}</p>}
        {!locked && data.location && (
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-soft">
            <MapPin size={14} aria-hidden /> {term(data.location)}
          </p>
        )}

        <div className="mt-4 flex justify-center gap-2">
          {count(counts.read, t("Read", "পড়া"))}
          {count(counts.followers + (st === "following" ? 1 : 0), t("Followers", "ফলোয়ার"), "followers")}
          {count(counts.following, t("Following", "ফলো করছেন"), "following")}
        </div>

        <div className="mt-4 flex items-center gap-2">
          <FollowButton handle={p.handle} size="md" className="min-w-40" />
          <ProfileMenu handle={p.handle} name={p.name} />
        </div>
        {mutuals.count > 0 && (
          <p className="mt-2 text-sm text-ink-soft">
            {t("Followed by", "ফলো করেন")} {mutuals.names.join(", ")}
            {mutuals.count > 2 && ` + ${num(mutuals.count - 2)} ${t("more", "জন")}`}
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
          {featured.length > 0 && (
            <section className="mt-8">
              <h2 className={head}>{t("Favourite 10", "প্রিয় ১০")}</h2>
              <ol className="grid grid-cols-5 gap-2">
                {featured.map((id) => {
                  const b = getBook(id);
                  return b ? (
                    <li key={id}>
                      <CoverMenu book={b}>
                        <Link href={bookHref(id)} className="block rounded-md">
                          <BookCover book={b} size="sm" fill />
                        </Link>
                      </CoverMenu>
                    </li>
                  ) : null;
                })}
              </ol>
            </section>
          )}

          <TheirCharacters handle={p.handle} name={p.name} />

          <TasteCompare handle={p.handle} />

          <OwnedSection ids={owned} onSeeAll={() => setOwnedOpen(true)} />

          <div className="mt-8">
            <Tabs
              label={t("Profile sections", "প্রোফাইল")}
              value={tab}
              onChange={setTab}
              tabs={[
                { id: "diary", label: `${t("Books read", "পড়া বই")} ${num(counts.read)}` },
                { id: "reviews", label: `${t("Reviews", "রিভিউ")} ${num(counts.reviews)}` },
                { id: "highlights", label: `${t("Highlights", "হাইলাইট")} ${num(counts.highlights)}` },
                ...(writes ? [{ id: "writing" as const, label: t("Pieces", "রচনা") }] : []),
                { id: "shelves", label: `${t("Shelves", "শেলফ")} ${num(counts.shelves)}` },
              ]}
            />
          </div>

          {tab === "writing" ? <WriterPieces by={p.handle} /> : <ProfileTab key={tab} handle={p.handle} name={p.name} list={tab} />}
        </>
      )}

      <Sheet open={ownedOpen && !locked} onClose={() => setOwnedOpen(false)} title={`${t("Owned", "নিজের কপি")} · ${num(owned.length)}`}>
        <ShelfGrid items={owned.map((id) => ({ id }))} />
      </Sheet>

      <Sheet
        open={list !== null}
        onClose={() => setList(null)}
        title={list === "followers" ? t("Followers", "ফলোয়ার") : t("Following", "ফলো করছেন")}
      >
        {list && (
          <PeopleList
            key={list}
            handle={p.handle}
            list={list}
            empty={list === "followers" ? t("No followers yet", "এখনো কোনো ফলোয়ার নেই") : t("Not following anyone", "কাউকে ফলো করছেন না")}
            onPick={() => setList(null)}
          />
        )}
      </Sheet>
    </>
  );
}

/** One tab: asked for when it is opened, a page at a time as I scroll. */
function ProfileTab({ handle, name, list }: { handle: string; name: string; list: ProfileList }) {
  const t = useT();
  const { items, next, ready, busy, failed, more, retry } = usePaged(`/api/readers/${encodeURIComponent(handle)}/items?list=${list}`);
  if (!ready) return failed ? <AutoMore onMore={retry} failed /> : <SkeletonCards rows={3} />;
  const none = {
    diary: <EmptyState compact icon={BookOpen} title={t("No books read yet", "এখনো কোনো বই পড়া হয়নি")} />,
    reviews: <EmptyState compact icon={Star} title={t("No reviews yet", "এখনো কোনো রিভিউ নেই")} />,
    highlights: <EmptyState compact icon={Highlighter} title={t("No highlights yet", "এখনো কোনো হাইলাইট নেই")} />,
    shelves: <EmptyState compact icon={Library} title={t("No public shelves", "কোনো পাবলিক শেলফ নেই")} />,
  }[list];
  const empty = !items.length && !next;
  if (empty && list !== "diary") return none;
  return (
    <>
      {!empty && <Items items={items} list={list} who={{ handle, name }} />}
      {next && (
        <AutoMore onMore={more} busy={busy} failed={failed}>
          <SkeletonCards rows={2} className="mt-3" />
        </AutoMore>
      )}
      {/* Books without a date end the list, so they wait for the last dated one. */}
      {list === "diary" && !next && <TheirUndatedBooks key={handle} handle={handle} none={empty && none} />}
    </>
  );
}

function Items({ items, list, who }: { items: ActivityItem[]; list: ProfileList; who: { handle: string; name: string } }) {
  const t = useT();
  const num = useNum();
  const now = useStableNow(60_000);
  if (list === "diary")
    return (
      <DiaryList
        items={items.flatMap((i) =>
          i.kind === "log"
            ? [{ id: i.id, bookId: i.log.bookId, date: i.log.date, rating: i.log.rating, review: !!i.log.review, reread: i.log.reread, href: i.log.review ? `/review/${i.id}` : bookHref(i.log.bookId) }]
            : [],
        )}
      />
    );
  return (
    <ul className={`flex flex-col ${list === "highlights" ? "gap-4" : list === "shelves" ? "gap-3" : "gap-2"}`}>
      {items.map((i) => (
        <li key={i.id}>
          {i.kind === "log" && <ReviewCard log={i.log} who={who} ago={shortAgo(i.at, now)} />}
          {i.kind === "highlight" && <HighlightCard h={i.highlight} showWho={false} />}
          {i.kind === "shelf" && <ShelfRow shelf={i.shelf} href={`/shelf/${i.id}`} countLabel={`${num(i.shelf.bookIds.length)} ${t("books", "বই")}`} />}
        </li>
      ))}
    </ul>
  );
}
