"use client";

// Studio → Posts (D-027, D-087): the verified owner of an author page writes a note, an excerpt or a short
// update for followers, or a piece (D-059): a whole poem, story or essay with its date and place, shown
// on the author page and in Community › Pieces. Without a page: pieces on my own profile (D-086).
// Limits from limits.ts; the server checks them again and counts posts and pieces per day. ?edit=<post id> opens one of mine in the same form.

import { BookPlus, Lock, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQueryState } from "@/components/highlights/highlight-lists";
import { useNum, useT } from "@/components/i18n";
import { meApi, newId } from "@/components/me-data";
import { useMe } from "@/components/me-store";
import { AddBooksSheet } from "@/components/shelf/add-books";
import { StoryRows } from "@/components/social/story-parts";
import { MovePieces } from "@/components/studio/move-pieces";
import { OwnBookSheet, useHasBooks } from "@/components/studio/own-books";
import { AuthorPostCard, kindLabel, pieceFormLabel, studioEditHref } from "@/components/social/author-posts";
import { PieceList } from "@/components/social/piece-library";
import { postsChanged, usePosts } from "@/components/social/posts-store";
import type { useMyPosts } from "@/components/studio/my-posts";
import { useToast } from "@/components/toast";
import { Button, Counter, Field, SectionHead, SkeletonList, field, textareaField } from "@/components/ui";
import { dayKey } from "@/lib/dates";
import {
  AUTHOR_EXCERPT_MAX_WORDS, AUTHOR_POST_MAX, PIECE_MAX_CHARS, PIECE_MAX_WORDS, PIECE_PLACE_MAX, type PieceForm, STUDIO_ANNOUNCEMENT_MAX,
  THREAD_TITLE_MAX, authorPostOk, fits, pieceOk,
} from "@/lib/limits";
import { getBook } from "@/lib/mock-data";
import type { AuthorPost, AuthorPostKind, MyPage, MyPosts } from "@/lib/reader-data";

/** `page`: the author page I post on; null = my own profile. */
export function StudioPosts({ mine: { data }, page }: { mine: ReturnType<typeof useMyPosts>; page: MyPage | null }) {
  const pageId = page?.id ?? null;
  const t = useT();
  const me = useMe();
  const q = useQueryState();
  const edit = q.get("edit");
  const [editing, setEditing] = useState<AuthorPost | null>(null);
  // The last few to look at; all of them, by title, in the list below.
  const recent = usePosts(me ? `by=${encodeURIComponent(pageId ?? me.handle)}&limit=3` : null).posts;

  // Lists carry a piece's opening only: fetch the whole post to edit it.
  useEffect(() => {
    if (!edit) return setEditing(null);
    let live = true;
    fetch(`/api/posts/${edit}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<AuthorPost>) : null))
      .catch(() => null)
      .then((p) => live && setEditing(p?.mine ? p : null));
    return () => {
      live = false;
    };
  }, [edit]);

  if (!data) return <SkeletonList rows={3} />;
  const done = () => {
    if (edit || q.get("story")) q.set({ edit: null, story: null });
    postsChanged();
  };
  const stories = data.stories.filter((s) => s.personId === pageId);
  const authorPages = data.pages.filter((p) => p.type === "person" && !p.dead);
  return (
    <div className="flex flex-col gap-6">
      {me?.isPrivate && (
        <Link href="/settings" className="flex items-center gap-2 rounded-2xl bg-surface-2 px-4 py-3 text-sm hover:underline">
          <Lock size={16} className="shrink-0" aria-hidden /> {t("Your account is private: only your approved followers see your posts", "আপনার অ্যাকাউন্ট প্রাইভেট: শুধু অনুমোদিত ফলোয়াররা পোস্ট দেখেন")}
        </Link>
      )}
      {data.own > 0 && (page ? <MovePieces key={page.id} to={page} count={data.own} ask /> : authorPages.map((p) => <MovePieces key={p.id} to={p} count={data.own} />))}
      {(!edit || editing) && <Composer key={editing?.id ?? `new-${pageId}-${q.get("story") ?? ""}`} page={pageId} post={editing} stories={stories} story={q.get("story")} onDone={done} onCancel={() => q.set({ edit: null })} />}
      {recent.length > 0 && (
        <section>
          <SectionHead title={t("Recent", "সাম্প্রতিক")} />
          <ul className="flex flex-col gap-3">
            {recent.map((p) => (
              <li key={p.id}>
                <AuthorPostCard post={p} showAuthor={false} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {stories.length > 0 && (
        <section>
          <SectionHead title={t("In parts", "পর্বে পর্বে")} />
          <StoryRows stories={stories} />
        </section>
      )}
      {me && recent.length > 0 && (
        <section>
          <SectionHead title={t("Everything", "সব লেখা")} />
          <PieceList by={pageId ?? me.handle} edit={studioEditHref} />
        </section>
      )}
    </div>
  );
}

/** `publisher`: an update for a publisher I am on the team of. `story`: open on a new part of this one. */
export function Composer({ page, publisher, post, stories = [], story, onDone, onCancel }: { page: string | null; publisher?: string; post: AuthorPost | null; stories?: MyPosts["stories"]; story?: string | null; onDone: () => void; onCancel: () => void }) {
  const t = useT();
  const n = useNum();
  const toast = useToast();
  // Kept until the post is saved, so a retry after a lost answer is still one post.
  const id = useRef(post?.id ?? newId());
  const continued = stories.find((s) => s.id === story && !s.finished);
  const [kind, setKind] = useState<AuthorPostKind>(post?.kind ?? (publisher || (page && !continued) ? "update" : "piece"));
  const [form, setForm] = useState<PieceForm>(post?.form ?? continued?.form ?? "poem");
  const [title, setTitle] = useState(post?.title ?? "");
  const [body, setBody] = useState(post?.body ?? "");
  const [written, setWritten] = useState(post?.written ?? dayKey());
  const [place, setPlace] = useState(post?.place ?? "");
  const [book, setBook] = useState<{ id: string; title: string } | null>(post?.book ?? null);
  // "" = stands alone, "new" = the first part of a new story, or the id of one that goes on.
  const [into, setInto] = useState(continued?.id ?? "");
  const newStory = useRef(newId());
  const [storyTitle, setStoryTitle] = useState("");
  const [last, setLast] = useState(false);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const piece = kind === "piece";
  const going = stories.filter((s) => !s.finished && s.form === form);
  const inParts = piece && !post && form !== "poem" && (into === "new" || going.some((s) => s.id === into));
  const isPart = inParts || !!post?.story;
  // A piece or an excerpt comes from the writer's own book, a publisher names its own; a note may name any.
  const ownOnly = piece || kind === "excerpt" || !!publisher;
  const hasBooks = useHasBooks(publisher ?? page);
  const max = kind === "update" ? STUDIO_ANNOUNCEMENT_MAX : piece ? PIECE_MAX_CHARS : AUTHOR_POST_MAX;
  const ok = piece
    ? pieceOk(body, form) && fits(title, THREAD_TITLE_MAX, isPart ? 0 : 1) && (!inParts || into !== "new" || fits(storyTitle, THREAD_TITLE_MAX, 1)) && fits(place, PIECE_PLACE_MAX) && Boolean(written) && written <= dayKey()
    : authorPostOk(body, kind) && fits(body, max, 1) && fits(title, THREAD_TITLE_MAX);

  const save = async () => {
    setBusy(true);
    const r = await meApi("PUT", `/api/me/posts/${id.current}`, { personId: page ?? undefined, publisherId: publisher, kind, title, body, bookId: book?.id, ...(piece ? { form, written, place } : {}), ...(inParts ? { storyId: into === "new" ? newStory.current : into, storyTitle, last } : {}) });
    setBusy(false);
    if (!r.ok) return toast(r.error ?? t("Not saved", "সংরক্ষিত হয়নি"), "error");
    toast(post ? t("Saved", "সংরক্ষিত") : t("Posted to followers", "ফলোয়ারদের কাছে পোস্ট হয়েছে"), "success");
    id.current = newId();
    setTitle("");
    setBody("");
    setPlace("");
    setBook(null);
    // The next one is most likely the next part.
    if (inParts) setInto(last ? "" : into === "new" ? newStory.current : into);
    newStory.current = newId();
    setStoryTitle("");
    setLast(false);
    onDone();
  };

  return (
    <form
      className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4 shadow-xs"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !busy) void save();
      }}
    >
      {post ? (
        <p className="font-semibold">{t("Edit post", "পোস্ট সম্পাদনা")}</p>
      ) : (
        page && (
          <div role="radiogroup" aria-label={t("Kind", "ধরন")} className="grid grid-cols-4 gap-1 rounded-full bg-surface-2 p-1 text-sm">
            {(["update", "note", "excerpt", "piece"] as const).map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => {
                  setKind(k);
                  setBook(null);
                }}
                className={`h-9 rounded-full transition-colors ${kind === k ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-soft hover:text-ink"}`}
              >
                {t(...kindLabel[k])}
              </button>
            ))}
          </div>
        )
      )}
      {piece && (
        <div role="radiogroup" aria-label={t("Form", "রূপ")} className="flex gap-2">
          {(Object.keys(PIECE_MAX_WORDS) as PieceForm[]).map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={form === f}
              onClick={() => setForm(f)}
              className={`h-9 rounded-full border px-4 text-sm transition-colors ${
                form === f ? "border-forest bg-forest font-medium text-on-forest" : "border-line bg-surface text-ink hover:border-line-strong"
              }`}
            >
              {t(...pieceFormLabel[f])}
            </button>
          ))}
        </div>
      )}
      {piece && !post && form !== "poem" && (
        <Field label={t("Parts", "পর্ব")}>
          {(a) => (
            <select {...a} value={inParts ? into : ""} onChange={(e) => setInto(e.target.value)} className={field}>
              <option value="">{t("All in one", "একসঙ্গে পুরোটা")}</option>
              <option value="new">{t("First part of a new one", "নতুন ধারাবাহিকের প্রথম পর্ব")}</option>
              {going.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title} · {t(`part ${s.parts + 1}`, `পর্ব ${n(s.parts + 1)}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
      {inParts && into === "new" && (
        <Field label={form === "essay" ? t("Name of the whole essay", "পুরো প্রবন্ধের নাম") : t("Name of the whole story", "পুরো গল্পের নাম")} aside={<Counter value={storyTitle} max={THREAD_TITLE_MAX} />}>
          {(a) => <input {...a} value={storyTitle} onChange={(e) => setStoryTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}
        </Field>
      )}
      {kind !== "update" && (
        <Field label={isPart ? t("Title of this part", "এই পর্বের শিরোনাম") : t("Title", "শিরোনাম")} hint={piece && !isPart ? undefined : t("Optional", "ঐচ্ছিক")} aside={<Counter value={title} max={THREAD_TITLE_MAX} />}>
          {(a) => <input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={THREAD_TITLE_MAX} className={field} />}
        </Field>
      )}
      {piece && (
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Written on", "লেখার তারিখ")}>{(a) => <input {...a} type="date" value={written} max={dayKey()} onChange={(e) => setWritten(e.target.value)} className={field} />}</Field>
          <Field label={t("Place", "স্থান")} hint={t("Optional", "ঐচ্ছিক")}>
            {(a) => <input {...a} value={place} onChange={(e) => setPlace(e.target.value)} maxLength={PIECE_PLACE_MAX} placeholder={t("Dhaka", "ঢাকা")} className={field} />}
          </Field>
        </div>
      )}
      <Field
        label={kind === "excerpt" ? t("Excerpt", "অংশবিশেষ") : piece ? t(...pieceFormLabel[form]) : t("Message", "বার্তা")}
        aside={<Counter value={body} max={max} maxWords={kind === "excerpt" ? AUTHOR_EXCERPT_MAX_WORDS : piece ? PIECE_MAX_WORDS[form] : undefined} />}
        hint={kind === "excerpt" || piece ? t("Your own writing only.", "শুধু নিজের লেখা।") : undefined}
      >
        {(a) => (
          <textarea
            {...a}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={max}
            rows={kind === "update" ? 3 : piece ? 10 : 6}
            placeholder={kind === "update" ? t("New book, fair news, signing…", "নতুন বই, মেলার খবর, স্বাক্ষর…") : ""}
            className={`${textareaField} ${kind === "excerpt" || piece ? "font-serif" : ""}`}
          />
        )}
      </Field>
      {book ? (
        <p className="flex items-center gap-2 rounded-xl bg-surface-2 pl-4 text-sm">
          <span className="min-w-0 flex-1 truncate font-serif">{book.title}</span>
          <button type="button" onClick={() => setBook(null)} aria-label={t("Remove the book", "বইটি সরান")} className="grid size-11 shrink-0 place-items-center rounded-full text-ink-soft hover:text-ink">
            <X size={16} aria-hidden />
          </button>
        </p>
      ) : ownOnly && !hasBooks ? null : (
        <Button variant="ghost" size="sm" className="self-start" onClick={() => setPicking(true)} type="button">
          <BookPlus size={16} aria-hidden /> {ownOnly && !publisher ? t("From my book", "আমার বই থেকে") : t("Link a book", "বই যুক্ত করুন")}
        </Button>
      )}
      {inParts && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" checked={last} onChange={(e) => setLast(e.target.checked)} className="size-5 accent-forest" />
          {t("This is the last part", "এটাই শেষ পর্ব")}
        </label>
      )}
      <div className="flex gap-3">
        {post && (
          <Button type="button" variant="outline" className="flex-1" onClick={onCancel}>
            {t("Cancel", "বাতিল")}
          </Button>
        )}
        <Button type="submit" disabled={!ok} loading={busy} className="flex-1">
          {post ? t("Save", "সংরক্ষণ") : t("Post", "পোস্ট করুন")}
        </Button>
      </div>
      {ownOnly ? (
        <OwnBookSheet
          page={publisher ?? page}
          open={picking}
          onClose={() => setPicking(false)}
          onPick={(b) => {
            setBook(b);
            setPicking(false);
          }}
        />
      ) : (
        <AddBooksSheet
          open={picking}
          onClose={() => setPicking(false)}
          bookIds={book ? [book.id] : []}
          onToggle={(bookId) => {
            const b = getBook(bookId);
            setBook({ id: bookId, title: b?.title ?? "" });
            setPicking(false);
          }}
        />
      )}
    </form>
  );
}
