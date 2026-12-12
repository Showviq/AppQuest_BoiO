"use client";

import { Bookmark, BookmarkCheck, Share2 } from "lucide-react";
import Link from "next/link";
import { notFound, useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ShelfTile } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { DiamondBorder } from "@/components/kantha/motifs";
import { useShelves } from "@/components/library/shelves-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, BackButton, Button, IconButton, Rail, SkeletonCovers } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { getPerson, getPublicShelf, publicShelves, useReaders } from "@/components/social/readers-store";
import { isServerItem, toggleShelfSave, useTalk } from "@/components/social/talk-store";
import { bookHref } from "@/lib/links";
import { groupNum } from "@/lib/dates";

// Saved shelves are a bookmark, not a like (D-018). Signed in: social.shelf_save (the count from
// the server already includes mine). Signed out: per browser, on top of the sample count.
const SAVED = "boio-saved-shelves";

function useSavedShelves() {
  const talk = useTalk();
  const toast = useToast();
  const [local, setLocal] = useState<string[]>([]);
  useEffect(() => {
    try {
      setLocal(JSON.parse(localStorage.getItem(SAVED) ?? "[]"));
    } catch {}
  }, []);
  const db = (id: string) => talk.server && isServerItem(id);
  const isSaved = (id: string) => (db(id) ? talk.saved.has(id) : local.includes(id));
  const count = (id: string, base: number) => (db(id) ? (talk.saveCount[id] ?? base) : base + (local.includes(id) ? 1 : 0));
  const toggle = (id: string, base: number) => {
    if (db(id)) {
      void toggleShelfSave(id, count(id, base)).then((r) => !r.ok && r.error && toast(r.error, "error"));
      return;
    }
    const next = local.includes(id) ? local.filter((x) => x !== id) : [...local, id];
    setLocal(next);
    try {
      localStorage.setItem(SAVED, JSON.stringify(next));
    } catch {}
  };
  return { isSaved, count, toggle };
}

export default function ShelfPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { shelves, ready: mineReady } = useShelves();
  const readers = useReaders();
  const ready = mineReady && readers.ready;
  const shelf = getPublicShelf(id);
  const mine = shelves.find((s) => s.id === id);

  // My own shelves have their own editable page.
  useEffect(() => {
    if (!shelf && ready && mine) router.replace(`/shelves/${id}`);
  }, [shelf, ready, mine, id, router]);

  if (!shelf) {
    if (!ready || mine) return <SkeletonCovers count={3} />;
    notFound();
  }
  return <PublicShelfView id={shelf.id} />;
}

function PublicShelfView({ id }: { id: string }) {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const saves = useSavedShelves();
  const shelf = getPublicShelf(id)!;
  const owner = getPerson(shelf.owner);
  const isSaved = saves.isSaved(shelf.id);
  const bookList = shelf.bookIds.map(getBook).filter((b): b is Book => Boolean(b));
  const more = publicShelves().filter((s) => s.id !== shelf.id && s.owner === shelf.owner);
  const others = more.length ? more : publicShelves().filter((s) => s.id !== shelf.id).slice(0, 4);

  return (
    <>
      <BackButton />

      <header className="stitch relative mt-2 overflow-hidden rounded-2xl bg-surface px-5 pb-5 pt-7 shadow-xs">
        <DiamondBorder className="absolute inset-x-0 top-0 text-teal opacity-40" />
        <p className="font-display text-2xs font-extrabold uppercase tracking-[0.15em] text-forest">{t("Shelf", "শেলফ")}</p>
        <h1 className="mt-1 break-words font-serif text-3xl leading-tight">{shelf.name}</h1>
        <Link href={`/u/${shelf.owner}`} className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full pr-3 hover:text-forest">
          <Avatar name={owner?.name ?? shelf.owner} size="sm" />
          <span className="text-sm">
            <span className="font-medium">{owner?.name ?? shelf.owner}</span> <span className="text-ink-soft">@{shelf.owner}</span>
          </span>
        </Link>
        {shelf.description && <p className="mt-2 text-body leading-relaxed text-ink-soft">{shelf.description}</p>}
        <p className="mt-3 text-sm tabular-nums text-ink-soft">
          {n(shelf.bookIds.length)} {t("books", "বই")} · {n(groupNum(saves.count(shelf.id, shelf.saves)))} {t("saves", "সেভ")}
        </p>
        <div className="mt-4 flex gap-2">
          <Button
            variant={isSaved ? "outline" : "primary"}
            aria-pressed={isSaved}
            onClick={() => {
              saves.toggle(shelf.id, shelf.saves);
              toast(isSaved ? t("Removed from saved", "সেভ থেকে সরানো হলো") : t("Shelf saved", "শেলফ সেভ হলো"), isSaved ? "info" : "success");
            }}
          >
            {isSaved ? <BookmarkCheck size={18} className="pop" aria-hidden /> : <Bookmark size={18} aria-hidden />}
            {isSaved ? t("Saved", "সেভ করা") : t("Save", "সেভ")}
          </Button>
          <IconButton
            label={t("Share", "শেয়ার")}
            onClick={() => {
              try {
                navigator.clipboard?.writeText(location.href);
              } catch {}
              toast(t("Link copied", "লিংক কপি হলো"), "success");
            }}
            className="border border-line bg-surface shadow-xs hover:border-line-strong"
          >
            <Share2 size={18} aria-hidden />
          </IconButton>
        </div>
      </header>

      <ol className="mt-8 grid grid-cols-3 gap-x-4 gap-y-6 sm:grid-cols-4">
        {bookList.map((b, i) => (
          <li key={b.id}>
            <Link href={bookHref(b.id)} className="group block rounded-lg">
              <span className="relative block">
                <BookCover book={b} fill />
                <span className="absolute -left-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-lime text-2xs font-bold text-on-lime shadow-sm" aria-hidden>
                  {n(i + 1)}
                </span>
              </span>
              <p className="mt-2 line-clamp-1 font-serif text-sm underline-offset-4 group-hover:underline">{b.title}</p>
              <p className="line-clamp-1 text-xs text-ink-soft">{b.author}</p>
              <Stars value={b.rating} size={11} />
            </Link>
          </li>
        ))}
      </ol>

      <section className="mt-10" aria-labelledby="h-more-shelves">
        <h2 id="h-more-shelves" className="mb-3 font-display text-xl font-extrabold tracking-tight">
          {more.length ? t(`More from ${owner?.name ?? shelf.owner}`, `${owner?.name ?? shelf.owner}-এর আরও শেলফ`) : t("More shelves", "আরও শেলফ")}
        </h2>
        <Rail className="gap-3 pb-2 pt-1">
          {others.map((s) => (
            <li key={s.id} className="w-44 shrink-0">
              <ShelfTile shelf={s} href={`/shelf/${s.id}`} />
            </li>
          ))}
        </Rail>
      </section>
    </>
  );
}
