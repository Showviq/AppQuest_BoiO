"use client";

import { BookX, Coffee, Droplets, Flame, Handshake, Moon, Telescope, Zap } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { Stars } from "@/components/stars";
import { BackButton, buttonClass, EmptyState, PageTitle } from "@/components/ui";
import { type MoodCard, type MoodIcon, moodCards } from "@/lib/mock/discovery";
import { books } from "@/lib/mock-data";
import { useTerm } from "@/lib/i18n-terms";
import { bookHref } from "@/lib/links";

const moodIcons: Record<MoodIcon, typeof Coffee> = {
  droplets: Droplets, coffee: Coffee, zap: Zap, telescope: Telescope, moon: Moon, flame: Flame, handshake: Handshake,
};

const booksFor = (m: MoodCard) => books.filter((b) => b.moods.includes(m.id)).sort((a, b) => b.rating - a.rating);

export default function Moods() {
  const [open, setOpen] = useState<MoodCard | null>(null);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const bn = useLang().lang === "bn";

  return (
    <>
      <BackButton />
      <PageTitle>{t("Moods", "মুড")}</PageTitle>

      <ul className="grid grid-cols-2 gap-4">
        {moodCards.map((m) => {
          const list = booksFor(m);
          const Icon = moodIcons[m.icon];
          return (
            <li key={m.id}>
              <button
                onClick={() => setOpen(m)}
                className="card-hover relative flex h-40 w-full flex-col justify-between overflow-hidden rounded-2xl p-4 text-left shadow-sm"
                style={{ background: m.bg, color: m.fg }}
              >
                <span className="grid size-10 place-items-center rounded-full bg-white/15" aria-hidden>
                  <Icon size={20} aria-hidden />
                </span>
                <span>
                  <span className="block font-serif text-lg leading-tight">{bn ? m.bn : m.label}</span>
                  <span className="text-xs opacity-90">
                    {n(list.length)} {t("books", "বই")}
                  </span>
                </span>
                {/* fanned covers */}
                <span className="pointer-events-none absolute -right-3 top-3 flex rotate-12 opacity-90" aria-hidden>
                  {list.slice(0, 2).map((b, i) => (
                    <span key={b.id} className={i ? "-ml-6" : ""}>
                      <BookCover book={b} size="sm" />
                    </span>
                  ))}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? (bn ? open.bn : open.label) : ""}>
        {open && (
          <>
            <p className="-mt-2 mb-3 text-sm text-ink-soft">{term(open.blurb)}</p>
            {booksFor(open).length === 0 && (
              <EmptyState
                compact
                icon={BookX}
                title={t("No books yet", "এখনো বই নেই")}
                action={
                  <Link href="/browse" className={buttonClass("outline", "sm")}>
                    {t("Browse", "ব্রাউজ")}
                  </Link>
                }
              />
            )}
            <ul className="divide-y divide-line">
              {booksFor(open).map((b) => (
                <li key={b.id}>
                  <Link href={bookHref(b.id)} className="-mx-2 flex gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-surface-2">
                    <BookCover book={b} size="sm" />
                    <div className="min-w-0">
                      <p className="font-serif text-lg leading-snug">{b.title}</p>
                      <p className="truncate text-sm text-ink-soft">{b.author}</p>
                      <Stars value={b.rating} size={12} />
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </Sheet>
    </>
  );
}
