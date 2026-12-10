"use client";

// My profile tabs (D-027): Diary · Reviews · Highlights · Shelves. Reading status
// (Read, Reading list, Not finished, Owned) lives in the Library, one link away.

import { BookOpen, Highlighter, NotebookPen, Plus, Settings2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { HighlightCard } from "@/components/highlights/highlight-ui";
import { useHighlights } from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { ShelfForm } from "@/components/library/shelf-form";
import { ShelfRow } from "@/components/library/shelf-tile";
import { useShelves } from "@/components/library/shelves-store";
import type { Entry } from "@/components/library-store";
import { DiaryList } from "@/components/profile/diary-list";
import { Sheet } from "@/components/sheet";
import { useFormatDate } from "@/components/log/review-card";
import { type MyLog, useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Badge, EmptyState, Tabs, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export type ProfileTab = "diary" | "reviews" | "highlights" | "shelves";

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
  const { logs } = useSocial();
  const { highlights } = useHighlights();
  const { shelves, create } = useShelves();
  const router = useRouter();
  const toast = useToast();
  const [newShelf, setNewShelf] = useState(false);

  const reviews = logs.filter((l) => l.review);
  const diary = logs
    .filter((l) => l.date)
    .map((l) => ({ id: l.id, bookId: l.bookId, date: l.date, rating: l.rating, review: Boolean(l.review), reread: l.reread, href: l.review ? `/review/${l.id}` : bookHref(l.bookId) }));
  const mine = [...highlights].sort((x, y) => y.created - x.created);

  const fmt = useFormatDate();
  const date = (l: MyLog) => fmt(l.date || new Date(l.created).toISOString().slice(0, 10));

  const tabs: { id: ProfileTab; label: string; n: number }[] = [
    { id: "diary", label: t("Diary", "ডায়েরি"), n: diary.length },
    { id: "reviews", label: t("Reviews", "রিভিউ"), n: reviews.length },
    { id: "highlights", label: t("Highlights", "হাইলাইট"), n: mine.length },
    { id: "shelves", label: t("Shelves", "শেলফ"), n: shelves.length },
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
          (diary.length === 0 ? (
            <EmptyState
              compact
              icon={BookOpen}
              title={t("No dated logs yet", "এখনো তারিখসহ কোনো লগ নেই")}
              action={
                <Link href="/library" className={buttonClass("secondary", "sm")}>
                  {t("Open Library", "লাইব্রেরি খুলুন")}
                </Link>
              }
            />
          ) : (
            <DiaryList items={diary} />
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
                        </p>
                        <p className="text-xs text-ink-soft">
                          {t("Read", "পড়েছি")} {date(r)}
                          {r.reread && ` · ${t("Reread", "আবার পড়া")}`}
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
              <Plus size={16} aria-hidden /> {t("New shelf", "নতুন শেলফ")}
            </button>
          </div>
        )}
      </div>

      <Sheet open={newShelf} onClose={() => setNewShelf(false)} title={t("New shelf", "নতুন শেলফ")}>
        <ShelfForm
          onSave={(d) => {
            const id = create(d);
            toast(t("Shelf created", "শেলফ তৈরি হয়েছে"), "success");
            setNewShelf(false);
            router.push(`/shelves/${id}`);
          }}
        />
      </Sheet>
    </section>
  );
}
