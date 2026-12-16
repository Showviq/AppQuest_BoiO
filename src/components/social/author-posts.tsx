"use client";

// Author posts (D-027): verified authors publish notes, excerpts, updates and pieces (D-059). Readers can like
// or dislike (one each, toggles); the like count is public, the dislike count is only shown to
// the author. Comments are two levels (Comments). Followed authors' posts reach Activity.
// Reactions, follows and my own posts (Studio) stay on this device until the backend.

import { BadgeCheck, CalendarDays, MapPin, MessageCircle, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { guestMay } from "@/components/guest-gate";
import { useFmt, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Comments } from "@/components/social/comments";
import { Badge, DemoBadge, cn } from "@/components/ui";
import { bookHref, postedPieceHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import { type AuthorPost, type AuthorPostKind, authorPosts } from "@/lib/mock/author-posts";
import { MOCK_PEOPLE } from "@/lib/mock/catalog-map";
import { getAuthor } from "@/lib/mock/pro";
import type { PieceForm } from "@/lib/limits";
import { useNow } from "@/components/clock";

const KEY = "boio-author-posts-v1";
type State = {
  reactions: Record<string, 1 | -1>;
  following: string[];
  /** Posts written in Studio (demo: as the signed-in author). */
  mine: AuthorPost[];
};
const seed: State = { reactions: {}, following: ["humayun-ahmed", "zafar-iqbal"], mine: [] };

type Ctx = State & {
  /** True once this device's saved state (my own posts, reactions) is loaded. */
  ready: boolean;
  all: AuthorPost[];
  react: (id: string, v: 1 | -1) => void;
  toggleFollow: (author: string) => void;
  publish: (p: Omit<AuthorPost, "id" | "created" | "likes" | "dislikes" | "comments">) => void;
  removeMine: (id: string) => void;
};
const AuthorPostsCtx = createContext<Ctx | null>(null);

export function AuthorPostsProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>(seed);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setS({ ...seed, ...JSON.parse(raw) });
    } catch {}
    setReady(true);
  }, []);
  const save = useCallback((f: (x: State) => State) => {
    if (!guestMay("social")) return;
    setS((cur) => {
      const next = f(cur);
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const value: Ctx = {
    ...s,
    ready,
    all: [...s.mine, ...authorPosts].sort((a, b) => b.created - a.created),
    react: (id, v) =>
      save((x) => {
        const r = { ...x.reactions };
        if (r[id] === v) delete r[id];
        else r[id] = v;
        return { ...x, reactions: r };
      }),
    toggleFollow: (a) => save((x) => ({ ...x, following: x.following.includes(a) ? x.following.filter((h) => h !== a) : [...x.following, a] })),
    publish: (p) =>
      save((x) => ({ ...x, mine: [{ ...p, id: `mine-${Date.now().toString(36)}`, created: Date.now(), likes: 0, dislikes: 0, comments: [] }, ...x.mine] })),
    removeMine: (id) => save((x) => ({ ...x, mine: x.mine.filter((p) => p.id !== id) })),
  };
  return <AuthorPostsCtx.Provider value={value}>{children}</AuthorPostsCtx.Provider>;
}

export function useAuthorPosts() {
  const c = useContext(AuthorPostsCtx);
  if (!c) throw new Error("useAuthorPosts outside AuthorPostsProvider");
  return c;
}

export const kindLabel: Record<AuthorPostKind, [string, string]> = {
  note: ["Note", "নোট"],
  excerpt: ["Excerpt", "অংশবিশেষ"],
  update: ["Update", "আপডেট"],
  piece: ["Piece", "রচনা"],
};

/** A piece's form, shown in place of "Piece". */
export const pieceFormLabel: Record<PieceForm, [string, string]> = {
  poem: ["Poem", "কবিতা"],
  story: ["Story", "গল্প"],
  essay: ["Essay", "প্রবন্ধ"],
};

function since(ts: number, now: number | null, t: (en: string, bn: string) => string, n: (x: number) => string) {
  if (now === null) return "";
  const h = Math.floor((now - ts) / 3_600_000);
  if (h < 1) return t("now", "এখন");
  if (h < 24) return t(`${h}h`, `${n(h)} ঘণ্টা`);
  return t(`${Math.floor(h / 24)}d`, `${n(Math.floor(h / 24))} দিন`);
}

/**
 * One author post. `asAuthor` shows the dislike count (Studio). A piece shows its opening and links to
 * its own page (PieceDetail); other posts expand in place.
 */
export function AuthorPostCard({ post, asAuthor = false, showAuthor = true }: { post: AuthorPost; asAuthor?: boolean; showAuthor?: boolean }) {
  const t = useT();
  const n = useNum();
  const clock = useNow(60_000);
  const [more, setMore] = useState(false);
  const a = getAuthor(post.author);
  const book = post.bookId ? getBook(post.bookId) : undefined;
  const slug = MOCK_PEOPLE[post.author]?.slug ?? post.author;
  const long = post.body.length > 280;
  const piece = post.kind === "piece";
  const label = piece && post.form ? pieceFormLabel[post.form] : kindLabel[post.kind];
  const href = postedPieceHref(post.id);

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {showAuthor && a && (
          <Link href={`/author/${slug}`} className="inline-flex items-center gap-1 font-semibold hover:text-forest">
            {t(a.nameAlt, a.name)} <BadgeCheck size={15} className="text-forest" aria-label={t("Verified author", "যাচাইকৃত লেখক")} />
          </Link>
        )}
        <Badge className="h-5 px-2 text-2xs">{t(...label)}</Badge>
        <span className="text-ink-soft">· {since(post.created, clock, t, (x) => n(x))}</span>
        {/* TODO(app DB): author posts are sample data until they are stored; the label goes with them. */}
        <DemoBadge className="ml-auto" />
      </header>
      {post.title &&
        (piece ? (
          <h3 className="mt-2 font-serif text-lg leading-snug">
            <Link href={href} className="hover:text-forest hover:underline">
              {post.title}
            </Link>
          </h3>
        ) : (
          <h3 className="mt-2 font-serif text-lg leading-snug">{post.title}</h3>
        ))}
      {piece && (post.written || post.place) && <PieceWhenWhere written={post.written} place={post.place} />}
      <p className={cn("mt-1 whitespace-pre-line break-words leading-relaxed", (post.kind === "excerpt" || piece) && "font-serif", piece ? "line-clamp-4" : long && !more && "line-clamp-6")}>
        {post.body}
      </p>
      {piece ? (
        <Link href={href} className="mt-1 inline-block text-sm font-medium text-forest hover:underline">
          {t("Read", "পড়ুন")}
        </Link>
      ) : (
        long && (
          <button type="button" onClick={() => setMore(!more)} className="mt-1 text-sm font-medium text-forest hover:underline">
            {more ? t("Show less", "কম দেখুন") : t("Read more", "আরও পড়ুন")}
          </button>
        )
      )}
      {book && (
        <Link href={bookHref(book.id)} className="mt-2 block font-serif text-sm text-forest hover:underline">
          {book.title}
        </Link>
      )}
      <PostReactions post={post} asAuthor={asAuthor} className="mt-3" />
    </article>
  );
}

/** Like, dislike (count shown to the author only) and comments in a sheet. */
function PostReactions({ post, asAuthor = false, className = "" }: { post: AuthorPost; asAuthor?: boolean; className?: string }) {
  const t = useT();
  const n = useNum();
  const { reactions, react } = useAuthorPosts();
  const [open, setOpen] = useState(false);
  const mine = reactions[post.id];
  const likes = post.likes + (mine === 1 ? 1 : 0);
  const dislikes = post.dislikes + (mine === -1 ? 1 : 0);
  const comments = post.comments.reduce((s, c) => s + 1 + (c.replies?.length ?? 0), 0);
  return (
    <>
      <footer className={cn("flex items-center gap-1 text-sm text-ink-soft", className)}>
        <button
          type="button"
          aria-pressed={mine === 1}
          onClick={() => react(post.id, 1)}
          className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 hover:bg-surface-2", mine === 1 && "font-semibold text-forest")}
        >
          <ThumbsUp size={16} fill={mine === 1 ? "currentColor" : "none"} aria-hidden />
          <span className="tabular-nums">{n(likes)}</span>
          <span className="sr-only">{t("likes", "লাইক")}</span>
        </button>
        <button
          type="button"
          aria-pressed={mine === -1}
          aria-label={t("Dislike (only the author sees this)", "অপছন্দ (শুধু লেখক দেখেন)")}
          title={t("Only the author sees dislikes", "অপছন্দ শুধু লেখক দেখেন")}
          onClick={() => react(post.id, -1)}
          className={cn("flex h-10 items-center gap-1.5 rounded-full px-3 hover:bg-surface-2", mine === -1 && "font-semibold text-ink")}
        >
          <ThumbsDown size={16} fill={mine === -1 ? "currentColor" : "none"} aria-hidden />
          {asAuthor && <span className="tabular-nums">{n(dislikes)}</span>}
        </button>
        <button type="button" onClick={() => setOpen(true)} className="flex h-10 items-center gap-1.5 rounded-full px-3 hover:bg-surface-2">
          <MessageCircle size={16} aria-hidden /> <span className="tabular-nums">{n(comments)}</span>
          <span className="sr-only">{t("comments", "মন্তব্য")}</span>
        </button>
      </footer>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("Comments", "মন্তব্য")}>
        <Comments initial={post.comments} sticky={false} />
      </Sheet>
    </>
  );
}

/**
 * A posted piece's own page (D-059), set like a famous piece's page: form, title, the author, when and
 * where it was written, the whole text, then reactions and comments.
 */
export function PieceDetail({ post }: { post: AuthorPost }) {
  const t = useT();
  const a = getAuthor(post.author);
  const slug = MOCK_PEOPLE[post.author]?.slug ?? post.author;
  const label = post.form ? pieceFormLabel[post.form] : kindLabel.piece;
  return (
    <article className="pb-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-forest">{t(...label)}</p>
      <h1 className="mt-1 font-serif text-3xl leading-tight">{post.title ?? t(...label)}</h1>
      {a && (
        <Link href={`/author/${slug}`} className="mt-2 inline-flex items-center gap-1 font-medium hover:text-forest">
          {t(a.nameAlt, a.name)} <BadgeCheck size={16} className="text-forest" aria-label={t("Verified author", "যাচাইকৃত লেখক")} />
        </Link>
      )}
      {(post.written || post.place) && <PieceWhenWhere written={post.written} place={post.place} />}
      <div className="mt-6 whitespace-pre-line break-words font-serif text-lg leading-loose">{post.body}</div>
      <PostReactions post={post} className="mt-6 border-t border-line pt-3" />
    </article>
  );
}

/** "12 Dec 2026 · Sylhet" under a piece's title. */
function PieceWhenWhere({ written, place }: { written?: string; place?: string }) {
  const fmt = useFmt();
  return (
    <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-soft">
      {written && (
        <span className="inline-flex items-center gap-1">
          <CalendarDays size={12} aria-hidden /> {fmt.date(written)}
        </span>
      )}
      {place && (
        <span className="inline-flex items-center gap-1">
          <MapPin size={12} aria-hidden /> {place}
        </span>
      )}
    </p>
  );
}
