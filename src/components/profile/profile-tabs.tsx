"use client";

// My profile tabs (D-018, Letterboxd model): Read · Reading list · Reviews · Shelves.
// Read and Reading list are reading status (library-store); Shelves are my lists.

import { BookOpen, Check, ChevronDown, NotebookPen, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { ShelfForm } from "@/components/library/shelf-form";
import { ShelfRow } from "@/components/library/shelf-tile";
import { useShelves } from "@/components/library/shelves-store";
import { type Entry, useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { useFormatDate } from "@/components/log/review-card";
import { type MyLog, useSocial } from "@/components/social/social-store";
import { Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Badge, EmptyState, Tabs, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { bookHref } from "@/lib/links";

export type ProfileTab = "read" | "list" | "reviews" | "shelves";
type Sort = "recent" | "rating" | "title";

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
  const { library } = useLibrary();
  const { logs } = useSocial();
  const { shelves, create } = useShelves();
  const router = useRouter();
  const toast = useToast();
  const [sort, setSort] = useState<Record<"read" | "list", Sort>>({ read: "recent", list: "recent" });
  const [sortOpen, setSortOpen] = useState(false);
  const [newShelf, setNewShelf] = useState(false);

  const lastLog = (bookId: string) => logs.find((l) => l.bookId === bookId); // logs are newest first
  const entries = Object.entries(library);
  const read = entries
    .filter(([, e]) => e.shelf === "read")
    .map(([id, e]) => ({ id, e, at: readAt(e, lastLog(id)), rating: e.rating ?? lastLog(id)?.rating }));
  const list = entries.filter(([, e]) => e.shelf === "want").map(([id, e]) => ({ id, e, at: e.updated, rating: e.rating }));
  const reviews = logs.filter((l) => l.review);

  const sorted = (items: typeof read, s: Sort) =>
    [...items].sort((a, b) =>
      s === "rating"
        ? (b.rating ?? 0) - (a.rating ?? 0)
        : s === "title"
          ? (getBook(a.id)?.title ?? "").localeCompare(getBook(b.id)?.title ?? "")
          : b.at - a.at
    );

  const sortLabels: Record<"read" | "list", Record<Sort, string>> = {
    read: { recent: t("Recently read", "সম্প্রতি পড়া"), rating: t("Rating", "রেটিং"), title: t("Title", "নাম") },
    list: { recent: t("Date added", "যোগের তারিখ"), rating: t("Rating", "রেটিং"), title: t("Title", "নাম") },
  };
  const fmt = useFormatDate();
  const date = (l: MyLog) => fmt(l.date || new Date(l.created).toISOString().slice(0, 10));

  const tabs: { id: ProfileTab; label: string; n: number }[] = [
    { id: "read", label: t("Read", "পড়েছি"), n: read.length },
    { id: "list", label: t("Reading list", "পড়ার তালিকা"), n: list.length },
    { id: "reviews", label: t("Reviews", "রিভিউ"), n: reviews.length },
    { id: "shelves", label: t("Shelves", "শেলফ"), n: shelves.length },
  ];

  const grid = (kind: "read" | "list") => {
    const items = sorted(kind === "read" ? read : list, sort[kind]);
    if (items.length === 0)
      return (
        <EmptyState
          compact
          icon={BookOpen}
          title={kind === "read" ? t("No books read yet", "এখনো কোনো বই পড়া হয়নি") : t("Reading list is empty", "পড়ার তালিকা খালি")}
          action={
            <Link href="/discover" className={buttonClass("primary", "sm")}>
              {t("Discover books", "বই খুঁজুন")}
            </Link>
          }
        />
      );
    return (
      <>
        <div className="mb-3 flex justify-end">
          <button
            type="button"
            onClick={() => setSortOpen(true)}
            aria-haspopup="dialog"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-sm transition hover:brightness-95"
          >
            <span className="sr-only">{t("Sort", "সাজান")}: </span>
            {sortLabels[kind][sort[kind]]} <ChevronDown size={14} aria-hidden />
          </button>
        </div>
        <ul className="grid grid-cols-4 gap-x-2.5 gap-y-3">
          {items.map(({ id, rating }) => {
            const b = getBook(id);
            if (!b) return null;
            return (
              <li key={id}>
                <Link href={bookHref(id)} className="flex flex-col gap-1 rounded-md">
                  <BookCover book={b} size="sm" fill />
                  {kind === "read" && (
                    <span className="flex h-3.5 items-center">{rating ? <Stars value={rating} size={10} /> : null}</span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </>
    );
  };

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
        {(tab === "read" || tab === "list") && grid(tab)}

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

      {(tab === "read" || tab === "list") && (
        <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title={t("Sort", "সাজান")}>
          <ul className="flex flex-col gap-1">
            {(Object.keys(sortLabels[tab]) as Sort[]).map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => {
                    setSort({ ...sort, [tab]: s });
                    setSortOpen(false);
                  }}
                  aria-current={sort[tab] === s || undefined}
                  className={`flex h-12 w-full items-center justify-between rounded-xl px-3 text-left transition-colors hover:bg-surface-2 ${
                    sort[tab] === s ? "bg-forest-soft font-semibold text-forest" : ""
                  }`}
                >
                  {sortLabels[tab][s]}
                  {sort[tab] === s && <Check size={18} aria-hidden />}
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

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
