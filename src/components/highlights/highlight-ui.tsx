"use client";

// Highlights (D-027): a short passage with page, optional note, spoiler switch and Public /
// Private, drawn as a book page. Each highlight has its own page (/highlights/[id]). The form is
// used by the + sheet, the book page (What readers say), /highlights and editing.

import { By } from "@/components/names";
import dynamic from "next/dynamic";
import { Check, Ellipsis, EyeOff, Globe, ImageDown, Lock, Pencil, Search, Trash2 } from "lucide-react";
import Link from "@/components/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import {
  type Highlight,
  type HighlightVisibility,
  useHighlights,
} from "@/components/highlights/highlights-store";
import { useNum, useT } from "@/components/i18n";
import { useMyAvatar } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { useAgo } from "@/components/social/community-format";
import { HeartButton } from "@/components/social/hearts";
import { useToast } from "@/components/toast";
import { Avatar, Badge, Button, SkeletonList, cn, searchField } from "@/components/ui";
import { bookHref, mockAuthorHref } from "@/lib/links";
import { authorSlugFor } from "@/lib/mock/author-entries";
import { type Book, getBook } from "@/lib/mock-data";
import { nameOf } from "@/components/social/readers-store";

/** A highlight's own page. */
export const highlightHref = (h: Pick<Highlight, "id">) => `/highlights/${encodeURIComponent(h.id)}`;
/** Link to the quote-card generator for a highlight. */
export const cardHref = (h: Pick<Highlight, "id">) => `/highlights/card?h=${encodeURIComponent(h.id)}`;

/** Small lock shown on my private highlights (only I ever see them). */
export function PrivateBadge() {
  const t = useT();
  return (
    <Badge>
      <Lock size={11} aria-hidden /> {t("Private", "প্রাইভেট")}
    </Badge>
  );
}

/**
 * Where a highlight comes from (D-028): "— Author, Book title" (the author leads, both linked),
 * then a small muted "highlighted by <reader> · date · p. N". The date waits for the clock
 * (components/clock.ts) so server and browser render the same.
 */
export function HighlightSource({
  h,
  showBook = true,
  showWho = true,
  className = "",
}: {
  h: Pick<Highlight, "bookId" | "handle" | "created" | "page" | "visibility">;
  showBook?: boolean;
  showWho?: boolean;
  className?: string;
}) {
  const t = useT();
  const num = useNum();
  const ago = useAgo();
  const myAvatar = useMyAvatar();
  const book = getBook(h.bookId);
  const mine = h.handle === "me";
  const who = mine ? t("You", "আপনি") : nameOf(h.handle);
  const bits = [ago(h.created), h.page ? `${t("p.", "পৃ.")} ${num(h.page)}` : null].filter(Boolean);
  return (
    <figcaption className={className}>
      {showBook && book && (
        <p className="text-sm leading-snug">
          <span aria-hidden className="text-ink-soft">— </span>
          <Link href={mockAuthorHref(authorSlugFor(book))} className="font-semibold text-ink underline-offset-4 hover:underline">
            <By b={book} />
          </Link>
          <span className="text-ink-soft">, </span>
          <Link href={bookHref(h.bookId)} className="font-serif italic text-forest underline-offset-4 hover:underline">
            {book.title}
          </Link>
        </p>
      )}
      <p className="mt-1 flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-2xs text-ink-soft">
        {showWho &&
          (mine ? (
            <span className="inline-flex items-center gap-1">
              <Avatar name={who} src={myAvatar} size="xs" /> {t("Highlighted by you", "আপনার হাইলাইট")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Avatar name={who} size="xs" />
              {t("highlighted by", "হাইলাইট করেছেন")}{" "}
              <Link href={`/u/${h.handle}`} className="font-medium text-ink-soft underline-offset-4 hover:text-ink hover:underline">
                {who}
              </Link>
            </span>
          ))}
        {bits.map((b, i) => (
          <span key={i} className="tabular-nums">
            {(showWho || i > 0) && <span aria-hidden>· </span>}
            {b}
          </span>
        ))}
        {mine && h.visibility === "private" && <PrivateBadge />}
      </p>
    </figcaption>
  );
}

/** A highlight as a book page: the passage first, then author and book, then who saved it. The passage opens its page. */
export function HighlightCard({
  h,
  showBook = true,
  showWho = true,
  compact = false,
  link = true,
  actions = true,
}: {
  h: Highlight;
  showBook?: boolean;
  showWho?: boolean;
  compact?: boolean;
  /** false on the highlight's own page. */
  link?: boolean;
  /** Share and owner-menu icons (off on the highlight's own page, which has buttons). */
  actions?: boolean;
}) {
  const t = useT();
  const [reveal, setReveal] = useState(false);
  const mine = h.handle === "me";
  const hidden = h.spoiler && !reveal;
  const quote = <blockquote className={cn("font-serif leading-[2rem] text-ink", compact ? "line-clamp-4 text-base" : "text-lg")}>{h.text}</blockquote>;

  return (
    <figure className={cn("page-paper px-5 pb-3 pt-5", compact && "px-4 pt-4")}>
      {hidden ? (
        <button
          type="button"
          onClick={() => setReveal(true)}
          className="flex min-h-16 w-full items-center justify-center gap-2 rounded-lg bg-surface-2/70 text-sm font-medium text-ink-soft hover:text-ink"
        >
          <EyeOff size={16} aria-hidden /> {t("Spoiler · tap to show", "স্পয়লার · দেখতে চাপুন")}
        </button>
      ) : link ? (
        <Link href={highlightHref(h)} className="block rounded-md hover:opacity-90" aria-label={t("Open highlight", "হাইলাইট খুলুন")}>
          {quote}
        </Link>
      ) : (
        quote
      )}
      {h.note && !hidden && <p className="mt-2 border-l-2 border-gold/60 pl-3 text-sm text-ink-soft">{h.note}</p>}
      <div className="mt-3 flex items-end gap-2">
        <HighlightSource h={h} showBook={showBook} showWho={showWho} className="min-w-0 flex-1" />
        <span className="flex shrink-0 items-center gap-1 text-xs text-ink-soft">
          {h.visibility === "public" && <HeartButton kind="highlight" id={h.id} own={mine} />}
          {!compact && actions && (
            <Link
              href={cardHref(h)}
              aria-label={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              title={t("Share as card", "কার্ড হিসেবে শেয়ার")}
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
            >
              <ImageDown size={16} aria-hidden />
            </Link>
          )}
          {mine && !compact && actions && <HighlightMenu h={h} />}
        </span>
      </div>
    </figure>
  );
}

/** Owner's overflow menu: Edit, Public / Private, Delete. */
export function HighlightMenu({ h, onDeleted }: { h: Highlight; onDeleted?: () => void }) {
  const t = useT();
  const toast = useToast();
  const { remove, setVisibility } = useHighlights();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const item = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left hover:bg-surface-2";
  const close = () => {
    setOpen(false);
    setConfirm(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t("Highlight options", "হাইলাইটের অপশন")}
        title={t("Options", "অপশন")}
        className="grid size-9 place-items-center rounded-full hover:bg-surface-2 hover:text-ink"
      >
        <Ellipsis size={16} aria-hidden />
      </button>
      <Sheet open={open} onClose={close} title={t("Highlight", "হাইলাইট")}>
        <div className="flex flex-col gap-1">
          <button
            type="button"
            className={item}
            onClick={() => {
              close();
              setEditing(true);
            }}
          >
            <Pencil size={18} aria-hidden /> {t("Edit", "সম্পাদনা")}
          </button>
          <p className="mt-2 px-3 text-xs font-semibold uppercase tracking-wide text-ink-soft">{t("Who can see it", "কারা দেখতে পাবেন")}</p>
          {(["public", "private"] as const).map((v) => (
            <button
              key={v}
              type="button"
              role="menuitemradio"
              aria-checked={h.visibility === v}
              className={item}
              onClick={() => {
                if (h.visibility !== v) {
                  setVisibility(h.id, v);
                  toast(v === "public" ? t("Highlight is public", "হাইলাইট এখন পাবলিক") : t("Highlight is private", "হাইলাইট এখন প্রাইভেট"), "success");
                }
                close();
              }}
            >
              <VisibilityIcon v={v} />
              <span className="flex-1">
                <span className="block">{visibilityLabel(v, t)}</span>
                <span className="block text-xs text-ink-soft">{visibilityHint(v, t)}</span>
              </span>
              {h.visibility === v && <Check size={18} className="text-forest" aria-hidden />}
            </button>
          ))}
          <div className="my-1 border-t border-line" />
          {confirm ? (
            <div className="flex items-center gap-2 px-3 py-2">
              <span className="flex-1 text-sm">{t("Delete this highlight?", "হাইলাইটটি মুছবেন?")}</span>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                {t("Cancel", "বাতিল")}
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => {
                  close();
                  remove(h.id);
                  toast(t("Highlight deleted", "হাইলাইট মুছে ফেলা হয়েছে"));
                  onDeleted?.();
                }}
              >
                {t("Delete", "মুছুন")}
              </Button>
            </div>
          ) : (
            <button type="button" className={cn(item, "text-danger")} onClick={() => setConfirm(true)}>
              <Trash2 size={18} aria-hidden /> {t("Delete", "মুছুন")}
            </button>
          )}
        </div>
      </Sheet>
      <Sheet open={editing} onClose={() => setEditing(false)} title={t("Edit highlight", "হাইলাইট সম্পাদনা")}>
        {editing && <HighlightForm editing={h} onDone={() => setEditing(false)} />}
      </Sheet>
    </>
  );
}

const visibilityLabel = (v: HighlightVisibility, t: (en: string, bn: string) => string) => (v === "public" ? t("Public", "পাবলিক") : t("Private", "প্রাইভেট"));
const visibilityHint = (v: HighlightVisibility, t: (en: string, bn: string) => string) =>
  v === "public"
    ? t("On your profile, the book page and Browse", "আপনার প্রোফাইল, বইয়ের পাতা ও ব্রাউজে")
    : t("Only you can see it", "শুধু আপনি দেখতে পাবেন");
function VisibilityIcon({ v }: { v: HighlightVisibility }) {
  return v === "public" ? <Globe size={18} aria-hidden /> : <Lock size={18} aria-hidden />;
}

/** Public / Private segmented toggle. */
export function VisibilityToggle({ value, onChange }: { value: HighlightVisibility; onChange: (v: HighlightVisibility) => void }) {
  const t = useT();
  return (
    <div>
      <div role="radiogroup" aria-label={t("Who can see it", "কারা দেখতে পাবেন")} className="inline-flex rounded-full border border-line bg-surface p-1">
        {(["public", "private"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={value === v}
            onClick={() => onChange(v)}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm transition-colors",
              value === v ? "bg-forest font-medium text-on-forest" : "text-ink-soft hover:text-ink",
            )}
          >
            {v === "public" ? <Globe size={15} aria-hidden /> : <Lock size={15} aria-hidden />} {visibilityLabel(v, t)}
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs text-ink-soft">{visibilityHint(value, t)}</p>
    </div>
  );
}

/** Searchable list of books with a count each; used to filter highlights by book. */
export function HighlightBookPicker({
  open,
  onClose,
  counts,
  onPick,
  title,
}: {
  open: boolean;
  onClose: () => void;
  /** null = still loading. */
  counts: Map<string, number> | null;
  onPick: (bookId: string) => void;
  title: string;
}) {
  const t = useT();
  const num = useNum();
  const [q, setQ] = useState("");
  const needle = q.trim().toLowerCase();
  const rows = [...(counts ?? [])]
    .map(([id, n]) => ({ book: getBook(id), n }))
    .filter((r): r is { book: Book; n: number } => Boolean(r.book))
    .filter((r) => !needle || r.book.title.toLowerCase().includes(needle) || r.book.author.toLowerCase().includes(needle))
    .sort((a, b) => b.n - a.n || a.book.title.localeCompare(b.book.title));
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <label className="relative block">
        <span className="sr-only">{t("Search books", "বই খুঁজুন")}</span>
        <Search size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Title or author", "বই বা লেখক")} className={searchField} autoComplete="off" />
      </label>
      <ul className="mt-3 flex flex-col">
        {rows.map(({ book, n }) => (
          <li key={book.id}>
            <button
              type="button"
              onClick={() => {
                onPick(book.id);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2"
            >
              <span className="w-9 shrink-0">
                <BookCover book={book} size="sm" fill />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif">{book.title}</span>
                <span className="block truncate text-xs text-ink-soft"><By b={book} /></span>
              </span>
              <span className="shrink-0 text-sm tabular-nums text-ink-soft">{num(n)}</span>
            </button>
          </li>
        ))}
        {!counts && (
          <li aria-label={t("Loading", "লোড হচ্ছে")}>
            <SkeletonList rows={3} />
          </li>
        )}
        {counts && rows.length === 0 && <li className="px-2 py-6 text-center text-sm text-ink-soft">{t("No books found", "কোনো বই পাওয়া যায়নি")}</li>}
      </ul>
    </Sheet>
  );
}

/** New highlight or edit one (highlight-form.tsx), fetched when its sheet opens. */
export const HighlightForm = dynamic(() => import("@/components/highlights/highlight-form").then((m) => m.HighlightForm), { ssr: false, loading: () => <SkeletonList rows={3} /> });
