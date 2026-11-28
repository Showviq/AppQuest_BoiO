"use client";

import { BookHeart, BookOpen, ChartPie, Check, Filter, Heart, NotebookPen, Target, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import {
  type Ownership,
  type Shelf,
  ownershipLabels,
  shelfLabels,
  shelfOrder,
  useLibrary,
} from "@/components/library-store";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { Badge, Button, EmptyState, IconButton, PageTitle, Progress, Tabs, buttonClass } from "@/components/ui";
import { getBook } from "@/lib/mock-data";

const tools = [
  { href: "/diary", label: "Diary", icon: NotebookPen },
  { href: "/goals", label: "Goals", icon: Target },
  { href: "/stats", label: "Stats", icon: ChartPie },
  { href: "/shelves", label: "Shelves", icon: BookHeart },
];

export default function Library() {
  const { library } = useLibrary();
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
            label={own ? `Filter: ${ownershipLabels[own]}` : "Filter"}
            className={`relative ${own ? "bg-forest-soft text-forest" : ""}`}
          >
            <Filter size={20} aria-hidden />
            {own && <span className="absolute right-2.5 top-2.5 size-2 rounded-full bg-gold" aria-hidden />}
          </IconButton>
        }
      >
        Library
      </PageTitle>

      <ul className="mb-6 grid grid-cols-4 gap-2">
        {tools.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <Link
              href={href}
              className="card-hover flex min-w-0 flex-col items-center gap-1 rounded-2xl border border-line bg-surface px-1 py-3 text-xs font-medium shadow-xs"
            >
              <Icon size={20} className="text-forest" aria-hidden />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>

      <Tabs
        label="Shelves"
        value={tab}
        onChange={setTab}
        tabs={shelfOrder.map((s) => ({
          id: s,
          label: (
            <>
              {shelfLabels[s]} <span className="font-normal tabular-nums text-ink-soft">{count(s)}</span>
            </>
          ),
        }))}
      />

      {own && (
        <button
          onClick={() => setOwn(null)}
          aria-label={`Clear filter: ${ownershipLabels[own]}`}
          className="mb-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-forest-soft pl-3 pr-2.5 text-xs font-medium text-forest transition hover:brightness-95"
        >
          {ownershipLabels[own]} <X size={14} aria-hidden />
        </button>
      )}

      {items.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={BookOpen}
            title={own ? `No ${ownershipLabels[own].toLowerCase()} books here` : "Nothing on this shelf yet"}
            action={
              own ? (
                <Button size="sm" variant="outline" onClick={() => setOwn(null)}>
                  Clear filter
                </Button>
              ) : (
                <Link href="/discover" className={buttonClass("primary", "sm")}>
                  Discover books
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
            const flags = (Object.keys(ownershipLabels) as Ownership[]).filter((k) => e[k]);
            return (
              <li key={id}>
                <Link href={`/book/${id}`} className="-mx-2 flex gap-4 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
                  <BookCover book={b} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-1.5 font-serif text-lg leading-snug">
                      <span className="min-w-0 break-words">{b.title}</span>
                      {e.favourite && (
                        <Heart size={14} className="shrink-0 text-danger" fill="currentColor" role="img" aria-label="Favourite" />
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
                            {ownershipLabels[k]}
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

      <Sheet open={filterOpen} onClose={() => setFilterOpen(false)} title="Ownership">
        <ul className="flex flex-col gap-1">
          {([null, ...Object.keys(ownershipLabels)] as (Ownership | null)[]).map((k) => (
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
                {k ? ownershipLabels[k] : "All"}
                {own === k && <Check size={18} className="text-forest" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </>
  );
}
