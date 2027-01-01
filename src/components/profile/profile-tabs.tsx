"use client";

// My profile tabs (D-027): Books read · Reviews · Highlights · Shelves · Pieces. Reading status
// (Read, Reading list, Not finished, Owned) lives in the Library, one link away.

import { BookOpen, Highlighter, ChevronRight, Feather, NotebookPen, PenLine, Plus, Settings2 } from "lucide-react";
import Link from "@/components/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { useHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { ShelfForm } from "@/components/library/shelf-form";
import { ShelfRow } from "@/components/library/shelf-tile";
import { useMe } from "@/components/me-store";
import { useShelves } from "@/components/library/shelves-store";
import { type Entry, type MyLog, isRead, useLibrary } from "@/components/library-store";
import { ReadingMark } from "@/components/log/reading-mark";
import { DiaryList } from "@/components/profile/diary-list";
import { MyUndatedBooks } from "@/components/profile/undated-books";
import { Sheet } from "@/components/sheet";
import { useFormatDate } from "@/components/log/review-card";
import { studioEditHref } from "@/components/social/author-posts";
import { WriterPieces } from "@/components/social/writing";
import { useMyPosts } from "@/components/studio/my-posts";
import { VideoMark } from "@/components/video/review-video";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Badge, EmptyState, Tabs, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";
import { isFinish } from "@/lib/reading";

export type ProfileTab = "diary" | "reviews" | "highlights" | "shelves" | "pieces";

/** A log's time: its "finished on" date, or when it was logged if that was left off. */
export function logTime(l: MyLog) {
  return (l.date && Date.parse(l.date)) || l.created;
}

/** When I last read a book: latest log, else latest session, else last change. */
export function readAt(e: Entry, log?: MyLog) {
  const fromLog = log ? logTime(log) : 0;
  const fromSessions = Math.max(0, ...(e.sessions ?? []).map((s) => s.date));
  return Math.max(fromLog, fromSessions) || e.updated;
}

export function ProfileTabs({ tab, onTab }: { tab: ProfileTab; onTab: (t: ProfileTab) => void }) {
  const t = useT();
  const num = useNum();
  const { library, logs } = useLibrary();
  const { highlights } = useHighlights();
  const { shelves, create } = useShelves();
  const router = useRouter();
  const toast = useToast();
  const me = useMe();
  const { data: posts } = useMyPosts();
  const pages = (posts?.pages ?? []).filter((p) => p.type === "person");
  const [newShelf, setNewShelf] = useState(false);

  const reviews = logs.filter((l) => l.review);
  const diary = logs
    .filter((l) => isFinish(l) && l.date)
    .map((l) => ({ id: l.id, bookId: l.bookId, date: l.date, rating: l.rating, review: Boolean(l.review), reread: l.reread, href: l.review ? `/review/${l.id}` : bookHref(l.bookId) }));
  const mine = [...highlights].sort((x, y) => y.created - x.created);

  const fmt = useFormatDate();
  const dated = new Set(diary.map((d) => d.bookId));
  const undated = Object.entries(library)
    .filter(([id, e]) => isRead(e) && !dated.has(id))
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([bookId, e]) => ({ bookId, rating: e.rating }));

  const tabs: { id: ProfileTab; label: string; n: number }[] = [
    { id: "diary", label: t("Books read", "পড়া বই"), n: dated.size + undated.length },
    { id: "reviews", label: t("Reviews", "রিভিউ"), n: reviews.length },
    { id: "highlights", label: t("Highlights", "হাইলাইট"), n: mine.length },
    { id: "shelves", label: t("Shelves", "শেলফ"), n: shelves.length },
    { id: "pieces", label: t("Pieces", "রচনা"), n: posts?.own ?? 0 },
  ];

  return (
    <section className="mt-8">
      <Tabs
        label={t("Profile", "প্রোফাইল")}
        value={tab}
        onChange={onTab}
        tabs={tabs.map((x) => ({
          id: x.id,
          label: (
            <>
              {x.label} <span className="font-normal tabular-nums text-ink-soft">{num(x.n)}</span>
            </>
          ),
        }))}
      />

      <div role="tabpanel" aria-label={tabs.find((x) => x.id === tab)?.label}>
        {tab === "diary" &&
          (diary.length + undated.length === 0 ? (
            <EmptyState
              compact
              icon={BookOpen}
              title={t("No books read yet", "এখনো কোনো বই পড়া হয়নি")}
              action={
                <Link href="/library" className={buttonClass("secondary", "sm")}>
                  {t("Open Library", "লাইব্রেরি খুলুন")}
                </Link>
              }
            />
          ) : (
            <>
              {diary.length > 0 && <DiaryList items={diary} />}
              <MyUndatedBooks items={undated} />
            </>
          ))}

        {tab === "highlights" &&
          (mine.length === 0 ? (
            <EmptyState compact icon={Highlighter} title={t("No highlights yet", "এখনো কোনো হাইলাইট নেই")} />
          ) : (
            <>
            {/* Only I see this view: all my highlights, private ones with a lock. Others see public ones. */}
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-xs text-ink-soft">{t("Others see only your public highlights.", "অন্যরা শুধু আপনার পাবলিক হাইলাইট দেখেন।")}</p>
              <Link href="/highlights" className={buttonClass("secondary", "sm", "shrink-0")}>
                <Settings2 size={15} aria-hidden /> {t("Manage in Library", "লাইব্রেরিতে সাজান")}
              </Link>
            </div>
            <ul className="flex flex-col gap-4">
              {mine.slice(0, 20).map((h) => (
                <li key={h.id}>
                  <HighlightCard h={h} />
                </li>
              ))}
            </ul>
            </>
          ))}

        {tab === "reviews" &&
          (reviews.length === 0 ? (
            <EmptyState
              compact
              icon={NotebookPen}
              title={t("No reviews yet", "এখনো কোনো রিভিউ নেই")}
            />
          ) : (
            <ul className="divide-y divide-line">
              {reviews.map((r) => {
                const b = getBook(r.bookId);
                if (!b) return null;
                return (
                  <li key={r.id}>
                    <Link href={`/review/${r.id}`} className="-mx-2 flex gap-3 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
                      <BookCover book={b} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="min-w-0 break-words font-serif text-lg leading-snug">{b.title}</span>
                          {r.rating ? <Stars value={r.rating} size={12} /> : null}
                          {r.videoId && <VideoMark />}
                        </p>
                        <p className="text-xs text-ink-soft">
                          {r.state || r.earlier ? <ReadingMark log={r} /> : r.date ? `${t("Read", "পড়েছি")} ${fmt(r.date)}` : null}
                        </p>
                        {r.spoiler && (
                          <Badge tone="danger" className="mt-1.5 h-5 px-2 text-2xs">
                            {t("Spoilers", "স্পয়লার")}
                          </Badge>
                        )}
                        <p className="mt-1.5 line-clamp-3 break-words leading-relaxed">{r.review}</p>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}

        {tab === "pieces" && (
          <div className="flex flex-col gap-4">
            {/* An author's pieces are on the author page (D-087). */}
            {pages.map((p) => (
              <Link key={p.id} href={`/author/${p.slug ?? p.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-2 shadow-xs hover:text-forest">
                <Feather size={18} className="shrink-0 text-ink-soft" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                <span className="text-xs text-ink-soft">{t("Author page", "লেখকের পাতা")}</span>
                <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
              </Link>
            ))}
            {me && !!posts?.own && (
              <Link href="/studio" className={buttonClass("secondary", "sm", "self-end")}>
                <PenLine size={15} aria-hidden /> {t("Write", "লিখুন")}
              </Link>
            )}
            {me && posts && posts.own > 0 && <WriterPieces by={me.handle} edit={studioEditHref} />}
            {(me === null || (me && posts?.own === 0 && pages.length === 0)) && (
              <EmptyState
                compact
                icon={Feather}
                title={t("No pieces yet", "এখনো কোনো রচনা নেই")}
                action={
                  <Link href="/studio" className={buttonClass("primary", "sm")}>
                    <PenLine size={15} aria-hidden /> {t("Write", "লিখুন")}
                  </Link>
                }
              />
            )}
          </div>
        )}

        {tab === "shelves" && (
          <div className="flex flex-col gap-2.5">
            {shelves.map((s) => (
              <ShelfRow
                key={s.id}
                shelf={s}
                href={`/shelves/${s.id}`}
                countLabel={`${num(s.bookIds.length)} ${t("books", "বই")}`}
              />
            ))}
            <button
              type="button"
              onClick={() => setNewShelf(true)}
              className="flex h-12 items-center justify-center gap-1.5 rounded-2xl border-[1.5px] border-dashed border-line-strong font-semibold text-forest transition-colors hover:bg-forest-soft"
            >
              <Plus size={16} aria-hidden /> {t("New shelves", "নতুন শেলফ")}
            </button>
          </div>
        )}
      </div>

      <Sheet open={newShelf} onClose={() => setNewShelf(false)} title={t("New shelves", "নতুন শেলফ")}>
        <ShelfForm
          onSave={(d) => {
            const id = create(d);
            toast(t("Shelves created", "শেলফ তৈরি হয়েছে"), "success");
            setNewShelf(false);
            router.push(`/shelves/${id}`);
          }}
        />
      </Sheet>
    </section>
  );
}
