"use client";

// Author posts (D-027): verified authors publish notes, excerpts and updates. Readers can like
// or dislike (one each, toggles); the like count is public, the dislike count is only shown to
// the author. Comments are two levels (Comments). Followed authors' posts reach Activity.
// Reactions, follows and my own posts (Studio) stay on this device until the backend.

import { BadgeCheck, MessageCircle, ThumbsDown, ThumbsUp } from "lucide-react";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Comments } from "@/components/social/comments";
import { Badge, cn } from "@/components/ui";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import { type AuthorPost, type AuthorPostKind, authorPosts } from "@/lib/mock/author-posts";
import { MOCK_PEOPLE } from "@/lib/mock/catalog-map";
import { getAuthor } from "@/lib/mock/pro";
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
  all: AuthorPost[];
  react: (id: string, v: 1 | -1) => void;
  toggleFollow: (author: string) => void;
  publish: (p: Omit<AuthorPost, "id" | "created" | "likes" | "dislikes" | "comments">) => void;
  removeMine: (id: string) => void;
};
const AuthorPostsCtx = createContext<Ctx | null>(null);

export function AuthorPostsProvider({ children }: { children: React.ReactNode }) {
  const [s, setS] = useState<State>(seed);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setS({ ...seed, ...JSON.parse(raw) });
    } catch {}
  }, []);
  const save = useCallback((f: (x: State) => State) => {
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
};

function since(ts: number, now: number | null, t: (en: string, bn: string) => string, n: (x: number) => string) {
  if (now === null) return "";
  const h = Math.floor((now - ts) / 3_600_000);
  if (h < 1) return t("now", "এখন");
  if (h < 24) return t(`${h}h`, `${n(h)} ঘণ্টা`);
  return t(`${Math.floor(h / 24)}d`, `${n(Math.floor(h / 24))} দিন`);
}

/** One author post. `asAuthor` shows the dislike count (Studio). */
export function AuthorPostCard({ post, asAuthor = false, showAuthor = true }: { post: AuthorPost; asAuthor?: boolean; showAuthor?: boolean }) {
  const t = useT();
  const n = useNum();
  const { reactions, react } = useAuthorPosts();
  const clock = useNow(60_000);
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(false);
  const a = getAuthor(post.author);
  const mine = reactions[post.id];
  const likes = post.likes + (mine === 1 ? 1 : 0);
  const dislikes = post.dislikes + (mine === -1 ? 1 : 0);
  const comments = post.comments.reduce((s, c) => s + 1 + (c.replies?.length ?? 0), 0);
  const book = post.bookId ? getBook(post.bookId) : undefined;
  const slug = MOCK_PEOPLE[post.author]?.slug ?? post.author;
  const long = post.body.length > 280;

  return (
    <article className="rounded-2xl border border-line bg-surface p-4 shadow-xs">
      <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {showAuthor && a && (
          <Link href={`/author/${slug}`} className="inline-flex items-center gap-1 font-semibold hover:text-forest">
            {t(a.nameAlt, a.name)} <BadgeCheck size={15} className="text-forest" aria-label={t("Verified author", "যাচাইকৃত লেখক")} />
          </Link>
        )}
        <Badge className="h-5 px-2 text-2xs">{t(...kindLabel[post.kind])}</Badge>
        <span className="text-ink-soft">· {since(post.created, clock, t, (x) => n(x))}</span>
      </header>
      {post.title && <h3 className="mt-2 font-serif text-lg leading-snug">{post.title}</h3>}
      <p className={cn("mt-1 whitespace-pre-line break-words leading-relaxed", post.kind === "excerpt" && "font-serif", long && !more && "line-clamp-6")}>{post.body}</p>
      {long && (
        <button type="button" onClick={() => setMore(!more)} className="mt-1 text-sm font-medium text-forest hover:underline">
          {more ? t("Show less", "কম দেখুন") : t("Read more", "আরও পড়ুন")}
        </button>
      )}
      {book && (
        <Link href={bookHref(book.id)} className="mt-2 inline-block font-serif text-sm text-forest hover:underline">
          {book.title}
        </Link>
      )}
      <footer className="mt-3 flex items-center gap-1 text-sm text-ink-soft">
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
    </article>
  );
}
