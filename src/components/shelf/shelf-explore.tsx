"use client";

// /shelves/explore (D-124): every public shelf, by name, genre, most saved or newest. The address keeps the choice.

import { BookHeart, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { AutoMore } from "@/components/auto-more";
import { LiveSearch } from "@/components/catalog/live-search";
import { ShelfTile } from "@/components/home/parts";
import { useT } from "@/components/i18n";
import { usePaged } from "@/components/social/paged-store";
import { shelvesOf } from "@/components/social/use-items";
import { BackButton, Chip, EmptyState, PageTitle, Rail, Skeleton, buttonClass } from "@/components/ui";
import { topGenres } from "@/lib/genres";

type Look = { q?: string; genre?: string; sort: "popular" | "new" };
const queryOf = ({ q, genre, sort }: Look) => {
  const p = new URLSearchParams();
  if (q) p.set("q", q);
  if (genre) p.set("genre", genre);
  if (sort === "new" && !q) p.set("sort", sort);
  return p.toString();
};

export function ShelfExplore({ q, genre, sort }: { q: string; genre?: string; sort: "popular" | "new" }) {
  const t = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const look: Look = { q, genre, sort };
  const go = (patch: Partial<Look>) => {
    const query = queryOf({ ...look, ...patch });
    start(() => router.replace(`/shelves/explore${query ? `?${query}` : ""}`, { scroll: false }));
  };
  const query = queryOf(look);
  const list = usePaged(`/api/shelves${query ? `?${query}` : ""}`);
  const shelves = shelvesOf(list.items);
  // The chosen genre first after "All": it is seen without scrolling.
  const genres = [...topGenres].sort((a, b) => Number(b.slug === genre) - Number(a.slug === genre));

  return (
    <>
      <BackButton href="/discover" />
      <PageTitle
        action={
          <Link href="/shelves" className={buttonClass("outline", "sm", "min-h-10")}>
            {t("My shelves", "আমার শেলফ")}
          </Link>
        }
      >
        {t("Explore shelves", "শেলফ খুঁজুন")}
      </PageTitle>
      <LiveSearch q={q} onSearch={(v) => go({ q: v })} busy={pending || (list.busy && !!q)} placeholder={t("Shelf name or topic", "শেলফের নাম বা বিষয়")} label={t("Search shelves", "শেলফ খুঁজুন")} />

      <Rail as="div" role="group" label={t("Filter", "ফিল্টার")} className="mt-3 items-center gap-2 pb-1">
        {!q && (
          <>
            <Chip active={sort === "popular"} onClick={() => go({ sort: "popular" })}>
              {t("Popular", "জনপ্রিয়")}
            </Chip>
            <Chip active={sort === "new"} onClick={() => go({ sort: "new" })}>
              {t("New", "নতুন")}
            </Chip>
            <span aria-hidden className="mx-1 h-6 w-px shrink-0 bg-line" />
          </>
        )}
        <Chip active={!genre} onClick={() => go({ genre: undefined })}>
          {t("All genres", "সব ধরন")}
        </Chip>
        {genres.map((g) => (
          <Chip key={g.slug} active={g.slug === genre} onClick={() => go({ genre: g.slug === genre ? undefined : g.slug })}>
            {t(g.en, g.bn)}
          </Chip>
        ))}
      </Rail>

      <div className="mt-5" aria-busy={!list.ready}>
        {!list.ready ? (
          list.failed ? (
            <AutoMore onMore={list.retry} failed />
          ) : (
            <Placeholders />
          )
        ) : shelves.length === 0 ? (
          <EmptyState
            icon={BookHeart}
            title={t("No shelves here yet", "এখানে এখনো শেলফ নেই")}
            action={
              <Link href="/shelves" className={buttonClass("secondary", "sm")}>
                <Plus size={16} aria-hidden /> {t("Make one", "একটি তৈরি করুন")}
              </Link>
            }
          />
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
              {shelves.map((s) => (
                <li key={s.id} className="min-w-0">
                  <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
                </li>
              ))}
            </ul>
            {list.next && (
              <AutoMore onMore={list.more} busy={list.busy} failed={list.failed}>
                <Placeholders />
              </AutoMore>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Placeholders() {
  const t = useT();
  return (
    <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <Skeleton key={i} className="aspect-video rounded-2xl" />
      ))}
    </div>
  );
}
