"use client";

import { BookHeart, BookOpen, ChartPie, Check, ChevronRight, Filter, Heart, NotebookPen, Target, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { useShelves } from "@/components/library/shelves-store";
import { type Ownership, type Shelf, useLibrary } from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { Badge, Button, EmptyState, IconButton, PageTitle, Progress, Tabs, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

const tools = [
  { href: "/diary", en: "Diary", bn: "ডায়েরি", icon: NotebookPen },
  { href: "/goals", en: "Goals", bn: "লক্ষ্য", icon: Target },
  { href: "/stats", en: "Stats", bn: "পরিসংখ্যান", icon: ChartPie },
];

// Reading status (not shelves): Read / Reading / Reading list, plus the finer states.
// Shelves are separate, user-made lists (see /shelves).
const statusOrder: Shelf[] = ["reading", "want", "read", "rereading", "onhold", "abandoned", "wishlist"];
const statusText: Record<Shelf, [string, string]> = {
  reading: ["Reading", "পড়ছি"],
  want: ["Reading list", "পড়ার তালিকা"],
  read: ["Read", "পড়েছি"],
  rereading: ["Rereading", "আবার পড়ছি"],
  onhold: ["On hold", "থামিয়ে রেখেছি"],
  abandoned: ["Abandoned", "ছেড়ে দিয়েছি"],
  wishlist: ["Wishlist", "কিনতে চাই"],
};
const ownText: Record<Ownership, [string, string]> = {
  owned: ["Owned", "আমার কাছে আছে"],
  forSale: ["For sale", "বিক্রি হবে"],
};
const ownKeys = Object.keys(ownText) as Ownership[];

export default function Library() {
  const { library } = useLibrary();
  const { shelves } = useShelves();
  const t = useT();
  const num = useNum();
  const status = (s: Shelf) => t(...statusText[s]);
  const ownLabel = (o: Ownership) => t(...ownText[o]);
  const [tab, setTab] = useState<Shelf>("reading");
  const [own, setOwn] = useState<Ownership | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);

  const count = (s: Shelf) => Object.values(library).filter((e) => e.shelf === s).length;
  const items = Object.entries(library)
    .filter(([, e]) => e.shelf === tab && (!own || e[own]))
    .sort(([, a], [, b]) => b.updated - a.updated);

  return (
    <>
      <PageTitle
        action={
          <IconButton
            onClick={() => setFilterOpen(true)}
            label={own ? `${t("Filter", "ফিল্টার")}: ${ownLabel(own)}` : t("Filter", "ফিল্টার")}
            className={`relative ${own ? "bg-forest-soft text-forest" : ""}`}
          >
            <Filter size={20} aria-hidden />
            {own && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-gold" aria-hidden />}
          </IconButton>
        }
      >
        {t("Library", "লাইব্রেরি")}
      </PageTitle>

      <ul className="mb-3 grid grid-cols-3 gap-2">
        {tools.map(({ href, en, bn, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="card-hover flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-line bg-surface px-1 py-3 text-xs font-medium shadow-xs"
            >
              <Icon size={20} className="text-forest" aria-hidden />
              <span className="max-w-full truncate">{t(en, bn)}</span>
            </Link>
          </li>
        ))}
      </ul>

      <Link
        href="/shelves"
        className="card-hover stitch mb-6 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs"
      >
        <BookHeart size={20} className="shrink-0 text-forest" aria-hidden />
        <span className="flex-1 font-medium">{t("Your shelves", "আপনার শেলফ")}</span>
        <span className="text-sm tabular-nums text-ink-soft">{num(shelves.length)}</span>
        <ChevronRight size={18} className="text-ink-soft" aria-hidden />
      </Link>

      <Tabs
        label={t("Reading status", "পড়ার অবস্থা")}
        value={tab}
        onChange={setTab}
        tabs={statusOrder.map((s) => ({
          id: s,
          label: (
            <>
              {status(s)} <span className="font-normal tabular-nums text-ink-soft">{num(count(s))}</span>
            </>
          ),
        }))}
      />

      {own && (
        <button
          onClick={() => setOwn(null)}
          aria-label={`${t("Clear filter", "ফিল্টার সরান")}: ${ownLabel(own)}`}
          className="mb-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-forest-soft pl-3 pr-2.5 text-xs font-medium text-forest transition hover:brightness-95"
        >
          {ownLabel(own)} <X size={14} aria-hidden />
        </button>
      )}

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={BookOpen}
            title={own ? t("No books match this filter", "এই ফিল্টারে কোনো বই নেই") : t("No books here yet", "এখানে এখনো কোনো বই নেই")}
            action={
              own ? (
                <Button size="sm" variant="outline" onClick={() => setOwn(null)}>
                  {t("Clear filter", "ফিল্টার সরান")}
                </Button>
              ) : (
                <Link href="/discover" className={buttonClass("primary", "sm")}>
                  {t("Discover books", "বই খুঁজুন")}
                </Link>
              )
            }
          />
        </div>
      ) : (
        <ul role="tabpanel" className="divide-y divide-line">
          {items.map(([id, e]) => {
            const b = getBook(id);
            if (!b) return null;
            const pct = Math.round((e.page / b.pages) * 100);
            const flags = ownKeys.filter((k) => e[k]);
            return (
              <li key={id}>
                <Link href={`/book/${id}`} className="-mx-2 flex gap-4 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
                  <BookCover book={b} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-serif text-lg leading-snug">
                      <span className="min-w-0 break-words">{b.title}</span>
                      {e.favourite && (
                        <Heart size={14} className="shrink-0 text-danger" fill="currentColor" role="img" aria-label={t("Favourite", "প্রিয়")} />
                      )}
                    </p>
                    <p className="truncate text-sm text-ink-soft">{b.author}</p>
                    {(tab === "reading" || tab === "rereading" || tab === "onhold") && (
                      <div className="mt-2 flex items-center gap-2">
                        <Progress value={pct} className="flex-1" />
                        <span className="text-xs tabular-nums text-ink-soft">
                          {e.page}/{b.pages}
                        </span>
                      </div>
                    )}
                    {e.rating && <Stars value={e.rating} />}
                    {flags.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {flags.map((k) => (
                          <Badge key={k} className="h-5 px-2 text-2xs font-medium">
                            {ownLabel(k)}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title={t("Ownership", "মালিকানা")}>
        <ul className="flex flex-col gap-1">
          {([null, ...ownKeys] as (Ownership | null)[]).map((k) => (
            <li key={k ?? "all"}>
              <button
                onClick={() => {
                  setOwn(k);
                  setFilterOpen(false);
                }}
                aria-current={own === k || undefined}
                className={`flex h-12 w-full items-center justify-between rounded-xl px-3 text-left transition-colors hover:bg-surface-2 ${
                  own === k ? "bg-forest-soft font-semibold text-forest" : ""
                }`}
              >
                {k ? ownLabel(k) : t("All", "সব")}
                {own === k && <Check size={18} className="text-forest" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
