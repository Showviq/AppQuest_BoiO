"use client";

// Small pieces every groups screen shares (D-083): picture, join button, a group in a list, a thread in a list.

import { BookOpen, ChartColumn, Check, Clock, EyeOff, Heart, Lock, Megaphone, MessageCircle, Pin, Plus, UsersRound } from "lucide-react";
import Link from "@/components/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { ensureBooks } from "@/components/book-loader";
import { guestMay } from "@/components/guest-gate";
import { useNum, useT } from "@/components/i18n";
import { useAgo, useCount } from "@/components/social/community-format";
import { meApi } from "@/components/me-data";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, cn } from "@/components/ui";
import { ReviewVideo } from "@/components/video/review-video";
import { type GroupCard, type MyPlace, type Thread, isIn } from "@/lib/groups";
import { bookHref } from "@/lib/links";
import { type Book, getBook } from "@/lib/mock-data";

export const groupHref = (id: string) => `/community/${id}`;
export const threadHref = (id: string) => `/thread/${id}`;

/** Fetches books this device doesn't know yet and draws again when they are here. */
export function useBooks(ids: (string | undefined)[]): (id?: string) => Book | undefined {
  const [, redraw] = useState(0);
  const key = [...new Set(ids.filter(Boolean))].sort().join(",");
  useEffect(() => {
    let gone = false;
    if (key) void ensureBooks(key.split(",")).then((added) => added && !gone && redraw((x) => x + 1));
    return () => {
      gone = true;
    };
  }, [key]);
  return (id) => (id ? getBook(id) : undefined);
}

export const useWhen = useAgo;

/** "Part 2 · pages 81–160". Page ranges are stored bare ("81–160"); an owner's own words ("Chapters 1–5") as written. */
export function usePartName() {
  const t = useT();
  const num = useNum();
  return (p: { n: number; label: string }) => {
    const part = t(`Part ${p.n}`, `পর্ব ${num(p.n)}`);
    if (p.label === String(p.n)) return part;
    return `${part} · ${/^\d+–\d+$/.test(p.label) ? t(`pages ${p.label}`, `পৃষ্ঠা ${num(p.label)}`) : num(p.label)}`;
  };
}

export function GroupIcon({ g, size = "size-12 text-xl" }: { g: { name: string; picture?: string }; size?: string }) {
  if (g.picture)
    // eslint-disable-next-line @next/next/no-img-element -- a small picture cropped on the owner's device
    return <img src={g.picture} alt="" aria-hidden className={`shrink-0 rounded-2xl bg-surface-2 object-cover ${size}`} />;
  return (
    <span aria-hidden className={`grid shrink-0 place-items-center rounded-2xl bg-forest-soft font-serif text-forest ${size}`}>
      {[...g.name][0]}
    </span>
  );
}

/** Channel, Private and Demo labels beside a name. */
export function GroupMarks({ g }: { g: Pick<GroupCard, "channel" | "private" | "demo"> }) {
  const t = useT();
  return (
    <>
      {g.private && (
        <span title={t("Private", "প্রাইভেট")} className="inline-flex shrink-0 text-ink-soft">
          <Lock size={13} aria-hidden />
          <span className="sr-only">{t("Private", "প্রাইভেট")}</span>
        </span>
      )}
      {g.channel && (
        <Badge className="h-5 shrink-0 gap-1 px-2 text-2xs">
          <Megaphone size={11} aria-hidden /> {t("Channel", "চ্যানেল")}
        </Badge>
      )}
      {g.demo && <Badge className="h-5 shrink-0 px-2 text-2xs">{t("Demo", "ডেমো")}</Badge>}
    </>
  );
}

/** Join / Follow, or ask to join. Nothing once I am in: leaving is in the group's menu. */
export function JoinButton({ g, onDone, size = "sm" }: { g: Pick<GroupCard, "id" | "name" | "channel" | "private" | "me">; onDone: (me: MyPlace) => void; size?: "sm" | "md" }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (isIn(g.me) || g.me === "banned") return null;
  const asked = g.me === "pending";
  const go = async () => {
    if (!guestMay("social")) return;
    setBusy(true);
    const r = await meApi("POST", `/api/me/groups/${g.id}/membership`, { join: !asked });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    const me = String(r.data?.me) as MyPlace;
    onDone(me);
    toast(me === "none" ? t("Request cancelled", "অনুরোধ বাতিল") : me === "pending" ? t("Request sent", "অনুরোধ পাঠানো হয়েছে") : g.channel ? `${t("Following", "ফলো করছেন")} ${g.name}` : `${t("Joined", "যোগ দিয়েছেন")} ${g.name}`, me === "none" ? "info" : "success");
  };
  return (
    <Button size={size} variant={asked ? "outline" : "primary"} loading={busy} aria-pressed={asked} onClick={go} className="shrink-0">
      {asked ? <Clock size={15} aria-hidden /> : <Plus size={15} aria-hidden />}
      {asked ? t("Requested", "অনুরোধ গেছে") : g.channel ? t("Follow", "ফলো") : g.private ? t("Ask to join", "যোগ দিতে চাই") : t("Join", "যোগ দিন")}
    </Button>
  );
}

/** A group in the list: name, one line about it, members, the book it is reading. */
export function GroupRow({ g, book, onDone }: { g: GroupCard; book?: Book; onDone: (me: MyPlace) => void }) {
  const t = useT();
  const count = useCount();
  return (
    <div className="flex items-center gap-3 py-2">
      <Link href={groupHref(g.id)} className="-mx-2 flex min-w-0 flex-1 items-center gap-3 rounded-2xl px-2 py-1.5 transition-colors hover:bg-surface-2">
        <GroupIcon g={g} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{g.name}</span>
          {g.about && <span className="block truncate text-sm text-ink-soft">{g.about}</span>}
          <span className="mt-0.5 flex items-center gap-2 text-xs tabular-nums text-ink-soft">
            <span className="flex shrink-0 items-center gap-1" aria-label={t(`${g.members} members`, `${count(g.members)} সদস্য`)}>
              <UsersRound size={12} aria-hidden /> {count(g.members)}
            </span>
            <GroupMarks g={g} />
            {book && (
              <span className="flex min-w-0 items-center gap-1">
                <BookOpen size={12} className="shrink-0" aria-hidden /> <span className="truncate">{book.title}</span>
              </span>
            )}
          </span>
        </span>
      </Link>
      {isIn(g.me) ? <Check size={18} className="shrink-0 text-forest" aria-label={t("Joined", "যুক্ত")} /> : <JoinButton g={g} onDone={onDone} />}
    </div>
  );
}

/** The book a thread is about: small cover and title, to the book's page. */
export function BookChip({ id, title, book }: { id: string; title: string; book?: Book }) {
  return (
    <Link href={bookHref(id)} className="inline-flex max-w-full items-center gap-2 rounded-xl border border-line bg-surface-2/60 py-1 pl-1 pr-3 text-sm transition-colors hover:border-line-strong">
      <span className="w-6 shrink-0">{book ? <BookCover book={book} size="sm" fill /> : <BookOpen size={16} aria-hidden className="m-1" />}</span>
      <span className="truncate font-serif">{book?.title ?? title}</span>
    </Link>
  );
}

/** The books a thread names: one with its title, several as a row of covers. `known` finds a book's cover. */
export function ThreadBooks({ books, known }: { books: Thread["books"]; known: (id?: string) => Book | undefined }) {
  if (books.length < 2) return books[0] ? <BookChip id={books[0].id} title={books[0].title} book={known(books[0].id)} /> : null;
  return (
    <ul className="flex gap-2">
      {books.map((b) => {
        const book = known(b.id);
        return (
          <li key={b.id} className="w-14 shrink-0">
            <Link href={bookHref(b.id)} aria-label={book?.title ?? b.title} title={book?.title ?? b.title} className="block rounded-md">
              {book ? <BookCover book={book} size="sm" fill /> : <span className="block aspect-[2/3] rounded-md bg-surface-2" />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** What a post carries besides words: the writer's shelf, review or a video. */
export function ThreadExtras({ th, book, full = false }: { th: Thread; book?: Book; full?: boolean }) {
  const t = useT();
  return (
    <>
      {th.videoId && <ReviewVideo id={th.videoId} book={book} title={th.title} className="mt-3" />}
      {th.review && (
        <Link href={`/review/${th.review.id}`} className="mt-3 block rounded-xl border-l-4 border-forest bg-surface-2/60 px-3 py-2 hover:bg-surface-2">
          {th.review.rating && <Stars value={th.review.rating} size={14} />}
          <span className={cn("mt-1 block whitespace-pre-line break-words text-sm", full ? "line-clamp-[12]" : "line-clamp-3")}>{th.review.text}</span>
        </Link>
      )}
      {th.shelf && (
        <Link href={`/shelf/${th.shelf.id}`} className="mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-line px-3 text-sm hover:border-line-strong">
          <BookOpen size={16} className="shrink-0 text-forest" aria-hidden />
          <span className="min-w-0 truncate font-medium">{th.shelf.name}</span>
          <span className="ml-auto shrink-0 text-xs text-ink-soft">{t("Shelves", "শেলফ")}</span>
        </Link>
      )}
    </>
  );
}

/**
 * A thread in a list. `where`: also say which group it is in (outside the group's page). A channel speaks
 * with its own name; who wrote it stands under it.
 */
export function ThreadCard({ th, known, where = false }: { th: Thread; known: (id?: string) => Book | undefined; where?: boolean }) {
  const t = useT();
  const num = useNum();
  const when = useWhen();
  const partName = usePartName();
  const name = th.by?.name ?? t("Former member", "সাবেক সদস্য");
  const channel = th.group.channel;
  return (
    <article className="relative rounded-2xl border border-line bg-surface p-4 shadow-xs transition-colors hover:border-line-strong">
      {where && !channel && (
        <Link href={groupHref(th.group.id)} className="relative z-10 mb-1 inline-block max-w-full truncate text-xs font-semibold text-forest hover:underline">
          {th.group.name}
        </Link>
      )}
      <div className="flex items-center gap-2 text-sm">
        {channel ? <GroupIcon g={th.group} size="size-9 text-base" /> : <Avatar name={name} size="sm" />}
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block truncate font-medium">{channel ? th.group.name : name}</span>
          <span className="block truncate text-xs text-ink-soft">
            {channel && `${name} · `}
            {when(channel ? th.created : th.active)}
          </span>
        </span>
        {th.by?.demo && <Badge className="h-5 px-2 text-2xs">{t("Demo", "ডেমো")}</Badge>}
        {th.pinned && !where && <Pin size={14} className="shrink-0 text-forest" aria-label={t("Pinned", "পিন করা")} />}
      </div>
      <h3 className="mt-2 break-words font-serif text-lg leading-snug">
        {/* The whole card opens the thread; links inside sit above it. */}
        <Link href={threadHref(th.id)} className="after:absolute after:inset-0 after:rounded-2xl">
          {th.part ? partName(th.part) : th.title}
        </Link>
      </h3>
      {th.spoiler ? (
        <p className="mt-1 flex items-center gap-1.5 text-sm text-danger">
          <EyeOff size={14} aria-hidden /> {t("Spoiler", "স্পয়লার")}
        </p>
      ) : (
        th.body && <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-body text-ink-soft">{th.body}</p>
      )}
      {!th.spoiler && (th.videoId || th.review || th.shelf) && (
        <div className="relative z-10">
          <ThreadExtras th={th} book={known(th.books[0]?.id)} />
        </div>
      )}
      {th.poll && !th.spoiler && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-forest">
          <ChartColumn size={15} aria-hidden /> {t("Poll", "পোল")} · {t(`${th.poll.total} ${th.poll.total === 1 ? "vote" : "votes"}`, `${num(th.poll.total)} ভোট`)}
        </p>
      )}
      {th.books.length > 1 && (
        <div className="relative z-10 mt-3 w-fit">
          <ThreadBooks books={th.books} known={known} />
        </div>
      )}
      <div className="mt-3 flex items-center gap-3 text-sm tabular-nums text-ink-soft">
        {th.books.length === 1 && (
          <span className="relative z-10 min-w-0">
            <ThreadBooks books={th.books} known={known} />
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-3">
          {th.hearts > 0 && (
            <span className="flex items-center gap-1" aria-label={t(`${th.hearts} hearts`, `${num(th.hearts)}টি হার্ট`)}>
              <Heart size={15} aria-hidden /> {num(th.hearts)}
            </span>
          )}
          <span className="flex items-center gap-1" aria-label={t(`${th.comments} replies`, `${num(th.comments)}টি উত্তর`)}>
            <MessageCircle size={15} aria-hidden /> {num(th.comments)}
          </span>
        </span>
      </div>
      {th.hidden && <p className="mt-2 text-xs text-danger">{t("Hidden after reports", "রিপোর্টের পর লুকানো")}</p>}
    </article>
  );
}

export function ThreadCards({ list, where }: { list: Thread[]; where?: boolean }) {
  const known = useBooks(list.flatMap((th) => th.books.map((b) => b.id)));
  return (
    <ul className="flex flex-col gap-3">
      {list.map((th) => (
        <li key={th.id}>
          <ThreadCard th={th} known={known} where={where} />
        </li>
      ))}
    </ul>
  );
}
