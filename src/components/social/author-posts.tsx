"use client";

// Author posts (D-027): verified authors publish notes, excerpts, updates and pieces (D-059). Readers can
// like or dislike (one each, toggles); the like count is public, the dislike count is only sent to the
// writer. Comments are two levels, with the author's own marked and one pinned. Demo writers are invented
// and carry the Demo label.

import { BadgeCheck, BookOpen, BookOpenText, CalendarDays, Check, ChevronLeft, ChevronRight, Ellipsis, EyeOff, Feather, Flag, type LucideIcon, MapPin, Megaphone, MessageCircle, MessageSquareText, Pencil, Pin, PinOff, Quote, ScrollText, ThumbsDown, ThumbsUp, Trash2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useRef } from "react";
import { useNow } from "@/components/clock";
import { guestMay } from "@/components/guest-gate";
import { useFmt, useNum, useT } from "@/components/i18n";
import { meApi, newId } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { StitchLine } from "@/components/kantha/motifs";
import { Sheet } from "@/components/sheet";
import { ReportSheet } from "@/components/shelf/shelf-talk";
import { Comments } from "@/components/social/comments";
import { StoryFollow } from "@/components/social/story-parts";
import { postsChanged, setAuthorFollow, useAuthorFollows, usePosts } from "@/components/social/posts-store";
import { useToast } from "@/components/toast";
import { Button, type ButtonSize, DemoBadge, IconButton, SectionHead, buttonClass, cn } from "@/components/ui";
import { shortAgo } from "@/lib/dates";
import { themeVars } from "@/lib/publisher-page";
import type { PieceForm } from "@/lib/limits";
import { authorHref, bookHref, postedPieceHref, publisherHref } from "@/lib/links";
import type { Comment } from "@/lib/mock/social";
import type { AuthorPost, AuthorPostKind, PostList, ReviewComment, Story } from "@/lib/reader-data";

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
export const postLabel = (p: AuthorPost) => (p.kind === "piece" && p.form ? pieceFormLabel[p.form] : kindLabel[p.kind]);
/** One colour for every piece, and a quieter card in another for an author's posts; the mark tells the kind. A publisher's update takes the publisher's own colours. */
const TONE: Record<PieceForm | AuthorPostKind, [colour: string, icon: LucideIcon]> = {
  poem: ["var(--rose)", Feather],
  story: ["var(--rose)", BookOpenText],
  essay: ["var(--rose)", ScrollText],
  piece: ["var(--rose)", Feather],
  excerpt: ["var(--teal)", Quote],
  note: ["var(--teal)", MessageSquareText],
  update: ["var(--teal)", Megaphone],
};
export const postTone = (p: AuthorPost) => TONE[p.kind === "piece" && p.form ? p.form : p.kind];
/** A post's own page. */
export const postHref = (p: AuthorPost) => (p.kind === "piece" ? postedPieceHref(p.id) : `/post/${p.id}`);
/** My post in the Studio form, on the page it belongs to. */
export const studioEditHref = (p: AuthorPost) => `/studio?tab=posts&page=${p.author.personId ?? "me"}&edit=${p.id}`;
/** The author page, or the writer's own profile. */
export const writerHref = (p: Pick<AuthorPost, "author">) => (p.author.publisherId ? publisherHref(p.author.slug ?? p.author.publisherId) : p.author.personId ? authorHref(p.author.slug ?? p.author.personId) : `/u/${p.author.handle}`);

function since(ts: number, now: number | null, t: (en: string, bn: string) => string, n: (x: number) => string) {
  if (now === null) return "";
  const h = Math.floor((now - ts) / 3_600_000);
  if (h < 1) return t("now", "এখন");
  if (h < 24) return t(`${h}h`, `${n(h)} ঘণ্টা`);
  return t(`${Math.floor(h / 24)}d`, `${n(Math.floor(h / 24))} দিন`);
}

/** The writer's name: verified mark for an author page, Demo label for an invented writer, neither for a reader who writes. */
export function Writer({ author, link = true, className = "" }: { author: AuthorPost["author"]; link?: boolean; className?: string }) {
  const t = useT();
  const name = t(author.nameEn, author.name);
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", className)}>
      {author.logo && (
        // eslint-disable-next-line @next/next/no-img-element -- cropped to size on upload, served by our own route
        <img src={author.logo} alt="" width={24} height={24} className="mr-0.5 size-6 shrink-0 rounded-md object-cover" />
      )}
      {link ? (
        <Link href={writerHref({ author })} className="truncate hover:text-forest">
          {name}
        </Link>
      ) : (
        <span className="truncate">{name}</span>
      )}
      {author.demo ? <DemoBadge /> : (author.personId || author.publisherId) && <BadgeCheck size={15} className="shrink-0 text-forest" role="img" aria-label={author.publisherId ? t("Verified publisher", "যাচাই করা প্রকাশক") : t("Verified author", "যাচাই করা লেখক")} />}
    </span>
  );
}

/** Follow a catalog author or publisher: their posts reach Activity and notifications. */
export function AuthorFollowButton({ personId, name, nameEn, size = "sm", className = "", publisher = false }: { personId: string; /** personId is a publisher's. */ publisher?: boolean; name: string; nameEn?: string; size?: ButtonSize; className?: string }) {
  const t = useT();
  const toast = useToast();
  const on = useAuthorFollows().has(personId);
  return (
    <Button
      size={size}
      variant={on ? "outline" : "primary"}
      aria-pressed={on}
      className={cn("shrink-0 px-3", className)}
      onClick={async () => {
        if (!guestMay("social")) return;
        const error = await setAuthorFollow(personId, !on, publisher);
        if (error) toast(error, "error");
        else toast(on ? t("Unfollowed", "আনফলো করা হলো") : t(`Following ${nameEn ?? name}`, `${name}-কে ফলো করছেন`), on ? "info" : "success");
      }}
    >
      {on ? <Check size={15} aria-hidden /> : <UserPlus size={15} aria-hidden />}
      {on ? t("Following", "ফলো করছেন") : t("Follow", "ফলো")}
    </Button>
  );
}

/** One post in a list. A piece shows its opening and links to its page; other posts expand in place. */
export function AuthorPostCard({ post, showAuthor = true }: { post: AuthorPost; showAuthor?: boolean }) {
  const t = useT();
  const n = useNum();
  const clock = useNow(60_000);
  const [more, setMore] = useState(false);
  const long = post.body.length > 280 || post.body.split("\n").length > 6;
  const piece = post.kind === "piece";
  const href = postHref(post);
  const [tone, Icon] = postTone(post);
  // On the publisher's own page (no name shown) the page has already set the colours, for its background.
  const own = post.author.colours;

  return (
    <article className={cn("tone relative overflow-hidden", post.kind !== "piece" && !own && "tone-quiet", "rounded-2xl border p-4 shadow-xs", own && showAuthor && "pub-theme")} style={{ ...(own && showAuthor && themeVars(own)), "--tone": own ? "var(--forest)" : tone } as React.CSSProperties}>
      {own ? (
        <span aria-hidden className="absolute inset-x-0 top-0 h-1.5" style={{ background: "linear-gradient(90deg, var(--pub-main) 75%, var(--pub-second) 75%)" }} />
      ) : (
        <StitchLine className="absolute inset-x-0 top-0 text-(--tone)" />
      )}
      <header className="flex items-center gap-2 text-sm">
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          {showAuthor && <Writer author={post.author} className="font-semibold" />}
          <span className="tone-label inline-flex h-5 items-center gap-1 rounded-full px-2 text-2xs font-medium">
            <Icon size={11} aria-hidden /> {t(...postLabel(post))}
          </span>
          {post.pinned && !showAuthor && <Pin size={13} className="text-ink-soft" role="img" aria-label={t("Pinned", "পিন করা")} />}
          <Link href={href} className="text-ink-soft hover:underline">
            {since(post.created, clock, t, (x) => n(x))}
          </Link>
        </span>
        <PostMenu post={post} className="-my-2 -mr-2" />
      </header>
      {post.hidden && <HiddenNote />}
      {post.story && <PartOf post={post} className="mt-2" />}
      {post.title && (
        <h3 className="mt-1 break-words font-serif text-lg leading-snug">
          <Link href={href} className="hover:text-forest hover:underline">
            {post.title}
          </Link>
        </h3>
      )}
      {piece && <PieceWhenWhere written={post.written} place={post.place} />}
      <p className={cn("mt-1 whitespace-pre-line break-words leading-relaxed", (post.kind === "excerpt" || piece) && "font-serif", piece ? "line-clamp-4" : long && !more && "line-clamp-6")}>{piece ? post.body.replace(/\n\s*\n/g, "\n") : post.body}</p>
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
      <LinkedBook post={post} />
      <PostActions post={post} className="-ml-3 mt-2" />
    </article>
  );
}

/** "The Blue Envelope · Part 3 of 5", to the story's page. */
function PartOf({ post, className = "" }: { post: AuthorPost; className?: string }) {
  const t = useT();
  const n = useNum();
  if (!post.story) return null;
  const { id, title, part, parts } = post.story;
  return (
    <p className={cn("flex min-w-0 items-center gap-1.5 text-sm text-ink-soft", className)}>
      <Link href={`/stories/${id}`} className="truncate font-serif text-forest hover:underline">
        {title}
      </Link>
      <span className="shrink-0">· {t(`Part ${part} of ${parts}`, `পর্ব ${n(part)}/${n(parts)}`)}</span>
    </p>
  );
}

function LinkedBook({ post }: { post: AuthorPost }) {
  if (!post.book) return null;
  return (
    <Link href={bookHref(post.book.slug ?? post.book.id)} className="mt-2 flex w-fit max-w-full items-center gap-1.5 font-serif text-sm text-forest hover:underline">
      <BookOpen size={14} className="shrink-0" aria-hidden /> <span className="truncate">{post.book.title}</span>
    </Link>
  );
}

function HiddenNote() {
  const t = useT();
  return (
    <p className="mt-2 flex items-center gap-1.5 text-xs text-danger">
      <EyeOff size={13} aria-hidden /> {t("Hidden after reports, until staff check it", "রিপোর্টের পর লুকানো, যাচাই পর্যন্ত")}
    </p>
  );
}

/** Edit and delete on my own post, report on anyone else's. */
function PostMenu({ post, className = "", onDeleted }: { post: AuthorPost; className?: string; onDeleted?: () => void }) {
  const t = useT();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [sure, setSure] = useState(false);
  const [report, setReport] = useState(false);
  const [busy, setBusy] = useState(false);
  const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left hover:bg-surface-2";
  if (!post.mine)
    return (
      <>
        <IconButton label={t("Report", "রিপোর্ট")} onClick={() => guestMay("social") && setReport(true)} className={cn("text-ink-soft", className)}>
          <Flag size={15} aria-hidden />
        </IconButton>
        <ReportSheet type="author_post" id={post.id} open={report} onClose={() => setReport(false)} />
      </>
    );
  const close = () => {
    setOpen(false);
    setSure(false);
  };
  const remove = async () => {
    setBusy(true);
    const r = await meApi("DELETE", `/api/me/posts/${post.id}`);
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not deleted", "মোছা হয়নি"), "error");
    close();
    toast(t("Deleted", "মুছে ফেলা হয়েছে"));
    postsChanged();
    onDeleted?.();
  };
  const pin = async () => {
    const r = await meApi("POST", `/api/me/posts/${post.id}/top`, { on: !post.pinned });
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    close();
    postsChanged();
  };
  return (
    <>
      <IconButton label={t("Post options", "পোস্টের অপশন")} onClick={() => setOpen(true)} className={cn("text-ink-soft", className)}>
        <Ellipsis size={18} aria-hidden />
      </IconButton>
      <Sheet open={open} onClose={close} title={sure ? t("Delete this post?", "পোস্টটি মুছবেন?") : (post.title ?? t(...postLabel(post)))}>
        {sure ? (
          <Button variant="danger" className="w-full" loading={busy} onClick={() => void remove()}>
            {t("Delete", "মুছুন")}
          </Button>
        ) : (
          <>
            {post.kind === "piece" && (
              <button type="button" onClick={() => void pin()} className={row}>
                {post.pinned ? <PinOff size={18} aria-hidden /> : <Pin size={18} aria-hidden />} {post.pinned ? t("Unpin", "পিন সরান") : t("Pin to the top", "সবার উপরে রাখুন")}
              </button>
            )}
            <Link href={post.author.publisherId ? `${writerHref(post)}?tab=posts&edit=${post.id}` : studioEditHref(post)} onClick={close} className={row}>
              <Pencil size={18} aria-hidden /> {t("Edit", "সম্পাদনা")}
            </Link>
            <button type="button" onClick={() => setSure(true)} className={cn(row, "text-danger")}>
              <Trash2 size={18} aria-hidden /> {t("Delete", "মুছুন")}
            </button>
          </>
        )}
      </Sheet>
    </>
  );
}

/** Like, dislike (the count: its writer only) and, in a list, the comments in a sheet. */
function PostActions({ post, inline = false, className = "" }: { post: AuthorPost; inline?: boolean; className?: string }) {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const [r, setR] = useState({ mine: post.reaction ?? 0, likes: post.likes });
  const [comments, setComments] = useState(post.comments);
  const [open, setOpen] = useState(false);
  // The list came again (another viewer, another day): its numbers win.
  useEffect(() => {
    setR({ mine: post.reaction ?? 0, likes: post.likes });
    setComments(post.comments);
  }, [post]);

  const react = async (v: 1 | -1) => {
    if (!guestMay("social")) return;
    const was = r;
    const value = was.mine === v ? 0 : v;
    setR({ mine: value, likes: Math.max(0, was.likes + (value === 1 ? 1 : 0) - (was.mine === 1 ? 1 : 0)) });
    const res = await meApi("POST", `/api/me/posts/${post.id}/reaction`, { value });
    if (res.ok) setR({ mine: value, likes: Number(res.data?.likes ?? 0) });
    else {
      setR(was);
      toast(res.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    }
  };
  const pill = "flex h-11 items-center gap-1.5 rounded-full px-3";
  return (
    <>
      <footer className={cn("flex items-center gap-1 text-sm text-ink-soft", className)}>
        {post.mine ? (
          <>
            <span className={pill} aria-label={t(`${r.likes} likes`, `${n(r.likes)}টি লাইক`)}>
              <ThumbsUp size={16} aria-hidden /> <span className="tabular-nums">{n(r.likes)}</span>
            </span>
            <span className={pill} aria-label={t(`${post.dislikes ?? 0} dislikes, only you see this`, `${n(post.dislikes ?? 0)}টি অপছন্দ, শুধু আপনি দেখেন`)}>
              <ThumbsDown size={16} aria-hidden /> <span className="tabular-nums">{n(post.dislikes ?? 0)}</span>
            </span>
          </>
        ) : (
          <>
            <button type="button" aria-pressed={r.mine === 1} onClick={() => void react(1)} className={cn(pill, "hover:bg-surface-2", r.mine === 1 && "font-semibold text-forest")}>
              <ThumbsUp size={16} fill={r.mine === 1 ? "currentColor" : "none"} aria-hidden />
              <span className="tabular-nums">{n(r.likes)}</span>
              <span className="sr-only">{t("likes", "লাইক")}</span>
            </button>
            <button
              type="button"
              aria-pressed={r.mine === -1}
              aria-label={t("Dislike (only the author sees this)", "অপছন্দ (শুধু লেখক দেখেন)")}
              title={t("Only the author sees dislikes", "অপছন্দ শুধু লেখক দেখেন")}
              onClick={() => void react(-1)}
              className={cn(pill, "hover:bg-surface-2", r.mine === -1 && "font-semibold text-ink")}
            >
              <ThumbsDown size={16} fill={r.mine === -1 ? "currentColor" : "none"} aria-hidden />
            </button>
          </>
        )}
        {!inline && (
          <button type="button" onClick={() => setOpen(true)} className={cn(pill, "hover:bg-surface-2")}>
            <MessageCircle size={16} aria-hidden /> <span className="tabular-nums">{n(comments)}</span>
            <span className="sr-only">{t("comments", "মন্তব্য")}</span>
          </button>
        )}
      </footer>
      {!inline && (
        <Sheet open={open} onClose={() => setOpen(false)} title={t("Comments", "মন্তব্য")}>
          {open && <PostComments post={post} onCount={setComments} />}
        </Sheet>
      )}
    </>
  );
}

const shape = (c: ReviewComment): Comment => ({
  id: c.id,
  user: c.name,
  handle: c.handle,
  text: c.text,
  ago: shortAgo(c.created),
  author: c.author,
  pinned: c.pinned,
  replies: c.replies?.map(shape),
});
const count = (l: ReviewComment[]) => l.reduce((n, c) => n + 1 + (c.replies?.length ?? 0), 0);

/** The comments under a post (/api/talk/author_post). The writer may pin one and delete any. */
function PostComments({ post, onCount }: { post: AuthorPost; onCount: (n: number) => void }) {
  const t = useT();
  const toast = useToast();
  const me = useMe();
  const [list, setList] = useState<ReviewComment[] | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/talk/author_post/${post.id}`, { cache: "no-store" }).catch(() => null);
    const next = r?.ok ? ((await r.json()) as { comments: ReviewComment[] }).comments : [];
    setList(next);
    onCount(count(next));
  }, [post.id, onCount]);
  useEffect(() => void load(), [load, me?.handle]);
  const loaded = list !== null;
  useEffect(() => {
    if (loaded && location.hash === "#comments") document.getElementById("comments")?.scrollIntoView({ block: "start" });
  }, [loaded]);
  // Pin and delete wait for a comment that is still being saved.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  if (!list) return null;

  const done = (r: { ok: boolean; error?: string }) => {
    if (!r.ok) toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    void load();
  };
  return (
    <Comments
      sticky={false}
      initial={list.map(shape)}
      canRemove={(c) => !!post.mine || c.handle === "me"}
      onRemove={(c) => void saving.current.then(() => meApi("DELETE", `/api/me/talk/comments/${c.id}`)).then(done)}
      onPin={post.mine ? (c) => void saving.current.then(() => meApi("POST", `/api/me/posts/${post.id}/pin`, { commentId: c.pinned ? null : c.id })).then(done) : undefined}
      onAdd={(c, parentId) => {
        const mine: ReviewComment = { id: newId(), handle: "me", name: "", text: c.text, created: Date.now(), mine: true, author: post.mine };
        setList((l) => (parentId ? (l ?? []).map((x) => (x.id === parentId ? { ...x, replies: [...(x.replies ?? []), mine] } : x)) : [...(l ?? []), mine]));
        saving.current = meApi("POST", "/api/me/talk/comments", { type: "author_post", targetId: post.id, parentId, id: mine.id, text: c.text }).then(done);
      }}
    />
  );
}

/**
 * A post's own page (D-059), set like a famous piece's page: form, title, the author, when and where it
 * was written, the whole text, then reactions and comments.
 */
export function PostDetail({ post, story }: { post: AuthorPost; story?: Story | null }) {
  const t = useT();
  const num = useNum();
  const router = useRouter();
  const [comments, setComments] = useState(post.comments);
  const piece = post.kind === "piece";
  const { personId, publisherId, name, nameEn } = post.author;
  const pageId = personId ?? publisherId;
  const at = story?.list.findIndex((p) => p.id === post.id) ?? -1;
  const before = at > 0 ? story?.list[at - 1] : undefined;
  const after = at >= 0 ? story?.list[at + 1] : undefined;
  return (
    <article className="pb-6">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-forest">{t(...postLabel(post))}</p>
        <PostMenu post={post} onDeleted={() => router.replace(piece ? "/pieces" : post.author.publisherId ? writerHref(post) : "/studio?tab=posts")} />
      </div>
      <PartOf post={post} className="mb-1" />
      {post.title && <h1 className="break-words font-serif text-3xl leading-tight">{post.title}</h1>}
      <div className="mt-2 flex items-center gap-3">
        <Writer author={post.author} className="font-medium" />
        {pageId && !post.mine && <AuthorFollowButton personId={pageId} publisher={!personId} name={name} nameEn={nameEn} size="xs" className="ml-auto" />}
      </div>
      {post.hidden && <HiddenNote />}
      {piece && <PieceWhenWhere written={post.written} place={post.place} />}
      <div className={cn("mt-6 whitespace-pre-line break-words", piece || post.kind === "excerpt" ? "font-serif text-lg leading-loose" : "leading-relaxed")}>{post.body}</div>
      <LinkedBook post={post} />
      {story && (
        <nav aria-label={t("Parts", "পর্বসমূহ")} className="mt-6 flex flex-wrap items-center gap-2">
          {before && (
            <Link href={postedPieceHref(before.id)} className={buttonClass("outline", "sm")}>
              <ChevronLeft size={16} aria-hidden /> {t("Previous part", "আগের পর্ব")}
            </Link>
          )}
          {after && (
            <Link href={postedPieceHref(after.id)} className={buttonClass("primary", "sm")}>
              {t("Next part", "পরের পর্ব")} <ChevronRight size={16} aria-hidden />
            </Link>
          )}
          {!after && <StoryFollow story={story} />}
        </nav>
      )}
      <PostActions post={post} inline className="mt-6 border-t border-line pt-3" />
      <section id="comments" aria-labelledby="h-comments" className="mt-6 scroll-mt-4">
        <h2 id="h-comments" className="mb-3 font-display text-xl font-extrabold tracking-tight">
          {t("Comments", "মন্তব্য")} {comments > 0 && <span className="tabular-nums text-ink-soft">{num(comments)}</span>}
        </h2>
        <PostComments post={post} onCount={setComments} />
      </section>
    </article>
  );
}

/** "12 Dec 2026 · Sylhet" under a piece's title. */
function PieceWhenWhere({ written, place }: { written?: string; place?: string }) {
  const fmt = useFmt();
  if (!written && !place) return null;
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

/** Cards, with "More" while there are older posts. */
export function PostCards({ posts, more, busy, onMore, showAuthor }: { posts: AuthorPost[]; more: boolean; busy: boolean; onMore: () => void; showAuthor?: boolean }) {
  const t = useT();
  return (
    <>
      <ul className="flex flex-col gap-3">
        {posts.map((p) => (
          <li key={p.id}>
            <AuthorPostCard post={p} showAuthor={showAuthor} />
          </li>
        ))}
      </ul>
      {more && (
        <Button variant="outline" className="mt-4 w-full" loading={busy} onClick={onMore}>
          {t("More", "আরও")}
        </Button>
      )}
    </>
  );
}

/** One author's or publisher's posts on their page; the first ones come rendered from the server. */
export function AuthorPostList({ personId, initial }: { personId: string; initial?: PostList }) {
  const { posts, more, busy, loadMore } = usePosts(`by=${personId}&kind=post`, initial);
  return <PostCards posts={posts} more={more} busy={busy} onMore={loadMore} showAuthor={false} />;
}

/** On a book's page: what its own author or translator posted about it. Nothing when they did not. */
export function BookPosts({ workId, className = "" }: { workId: string; className?: string }) {
  const t = useT();
  const { posts, more, busy, loadMore } = usePosts(`book=${workId}&limit=3`);
  if (!posts.length) return null;
  return (
    <section className={className}>
      <SectionHead title={t("From the author", "লেখকের কথা")} />
      <PostCards posts={posts} more={more} busy={busy} onMore={loadMore} />
    </section>
  );
}
