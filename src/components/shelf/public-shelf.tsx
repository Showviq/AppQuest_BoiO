"use client";

// Someone else's shelf, from its shared link (D-018, D-079). Works signed out.

import { BookHeart, Bookmark, BookmarkCheck, Flag, Share2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ensureBooks } from "@/components/book-loader";
import { guestMay } from "@/components/guest-gate";
import { ShelfTile } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { hasRead } from "@/lib/reading";
import { useLibrary } from "@/components/library-store";
import { useMe } from "@/components/me-store";
import { publicShelves, useReaders } from "@/components/social/readers-store";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Badge, Button, EmptyState, IconButton, Rail, Skeleton, buttonClass } from "@/components/ui";
import { groupNum } from "@/lib/dates";
import type { ShelfPage, ShelfView } from "@/lib/reader-data";
import { useSavedShelves } from "./saved-shelves";
import { ShelfBooks, ViewSwitch } from "./shelf-books";
import { ShelfCover } from "./shelf-cover";
import { ShelfShare } from "./shelf-share";
import { ReportSheet, TalkComments, TalkHeart } from "./shelf-talk";

export function PublicShelfView({ id }: { id: string }) {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const router = useRouter();
  const me = useMe();
  useReaders();
  const saves = useSavedShelves();
  const { library } = useLibrary();
  const [page, setPage] = useState<ShelfPage | "missing" | null>(null);
  const [view, setView] = useState<ShelfView | null>(null);
  const [sheet, setSheet] = useState<"share" | "report" | null>(null);
  const [, redraw] = useState(0);

  useEffect(() => {
    let gone = false;
    fetch(`/api/shelves/${encodeURIComponent(id)}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<ShelfPage>) : null))
      .catch(() => null)
      .then((p) => {
        if (gone) return;
        if (p?.mine) return router.replace(`/shelves/${id}${location.hash}`); // mine has its own, editable page
        setPage(p ?? "missing");
        void ensureBooks(p?.shelf.bookIds ?? []).then((added) => added && !gone && redraw((x) => x + 1));
      });
    return () => {
      gone = true;
    };
  }, [id, router, me?.handle]);

  if (page === "missing")
    return (
      <>
        <BackButton href="/discover" />
        <div className="mt-8">
          <EmptyState
            icon={BookHeart}
            title={t("Shelves not found", "শেলফ পাওয়া যায়নি")}
            action={
              <Link href="/discover" className={buttonClass("primary", "sm")}>
                {t("Discover", "খুঁজে দেখুন")}
              </Link>
            }
          />
        </div>
      </>
    );
  if (!page)
    return (
      <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="pt-12">
        <Skeleton className="aspect-video w-full rounded-2xl" />
        <Skeleton className="mt-4 h-8 w-1/2" />
        <Skeleton className="mt-2 h-4 w-1/3" />
      </div>
    );

  const { shelf, owner } = page;
  const base = shelf.saves ?? 0;
  const isSaved = saves.isSaved(id);
  const isRead = (b: string) => hasRead(library[b]);
  const readCount = shelf.bookIds.filter(isRead).length;
  const total = shelf.bookIds.length;
  const all = publicShelves().filter((s) => s.id !== id && s.bookIds.length > 0);
  const more = all.filter((s) => s.owner === owner.handle);
  const others = more.length ? more : all.slice(0, 6);

  return (
    <>
      <BackButton />
      <ShelfCover shelf={shelf} className="shadow-sm" />
      <h1 className="mt-4 break-words font-serif text-3xl leading-tight">{shelf.name}</h1>
      <Link href={`/u/${owner.handle}`} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-full pr-3 text-sm hover:text-forest">
        <Avatar name={owner.name} size="sm" />
        <span className="font-medium">{owner.name}</span>
        <span className="text-ink-soft">@{owner.handle}</span>
        {owner.demo && <Badge>{t("Demo", "ডেমো")}</Badge>}
      </Link>
      {shelf.description && <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-ink-soft">{shelf.description}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <TalkHeart key={me?.handle ?? ""} type="shelf" id={id} hearts={shelf.hearts ?? 0} hearted={page.hearted} own={false} />
        <Button
          variant={isSaved ? "outline" : "primary"}
          aria-pressed={isSaved}
          onClick={() => {
            saves.toggle(id, base);
            toast(isSaved ? t("Removed from saved", "সেভ থেকে সরানো হলো") : t("Shelves saved", "শেলফ সেভ হলো"), isSaved ? "info" : "success");
          }}
        >
          {isSaved ? <BookmarkCheck size={18} className="pop" aria-hidden /> : <Bookmark size={18} aria-hidden />}
          {isSaved ? t("Saved", "সেভ করা") : t("Save", "সেভ")}
          <span className="tabular-nums opacity-80">{n(groupNum(saves.count(id, base)))}</span>
        </Button>
        <IconButton label={t("Share", "শেয়ার")} onClick={() => setSheet("share")} className="border border-line hover:border-line-strong">
          <Share2 size={18} aria-hidden />
        </IconButton>
        <IconButton label={t("Report", "রিপোর্ট")} onClick={() => guestMay("social") && setSheet("report")} className="ml-auto text-ink-soft">
          <Flag size={17} aria-hidden />
        </IconButton>
      </div>

      {me && total > 0 && (
        <div className="mt-6">
          <p className="mb-1.5 text-sm tabular-nums">
            {t(`You've read ${readCount} of ${total}`, `${n(total)}টির মধ্যে ${n(readCount)}টি পড়েছেন`)}
          </p>
          <div className="h-2 overflow-hidden rounded-full bg-surface-2" aria-hidden>
            <div className="h-full rounded-full bg-lime" style={{ width: `${(readCount / total) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="mb-5 mt-8 flex items-center justify-between gap-3">
        <span className="text-sm tabular-nums text-ink-soft">
          {n(total)} {t("books", "বই")}
        </span>
        <ViewSwitch value={view ?? shelf.view ?? "covers"} onChange={setView} />
      </div>
      <ShelfBooks bookIds={shelf.bookIds} notes={shelf.notes} numbered={shelf.numbered} view={view ?? shelf.view ?? "covers"} read={me ? isRead : undefined} />

      <TalkComments type="shelf" id={id} owner={false} />

      {others.length > 0 && (
        <section className="mt-10" aria-labelledby="h-more-shelves">
          <h2 id="h-more-shelves" className="mb-3 font-display text-xl font-extrabold tracking-tight">
            {more.length ? t(`More from ${owner.name}`, `${owner.name}-এর আরও শেলফ`) : t("More shelves", "আরও শেলফ")}
          </h2>
          <Rail className="gap-3 pb-2 pt-1">
            {others.map((s) => (
              <li key={s.id} className="w-52 shrink-0">
                <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
              </li>
            ))}
          </Rail>
        </section>
      )}

      <ShelfShare shelf={{ ...shelf, owner: owner.name }} open={sheet === "share"} onClose={() => setSheet(null)} />
      <ReportSheet type="shelf" id={id} open={sheet === "report"} onClose={() => setSheet(null)} />
    </>
  );
}
