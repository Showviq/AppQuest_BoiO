"use client";

import {
  Bookmark, BookmarkPlus, Check, ChevronDown, Download, Moon, Pause, Play, RotateCcw, RotateCw, SkipBack,
  SkipForward, Trash2, X,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { Sheet } from "@/components/sheet";
import { useToast } from "@/components/toast";
import { EmptyState, IconButton, Progress } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { chapterStarts, fmtTime, getNarrator, totalSecs } from "@/lib/mock/audio";
import { type Sleep, useAudio } from "./audio-store";
import { audioHref } from "@/lib/links";

const speeds = [0.75, 1, 1.25, 1.5, 2];
const sleeps: { label: string; bn: string; value: Sleep }[] = [
  { label: "Off", bn: "বন্ধ", value: null },
  { label: "15m", bn: "১৫ মি.", value: { kind: "mins", left: 15 * 60 } },
  { label: "30m", bn: "৩০ মি.", value: { kind: "mins", left: 30 * 60 } },
  { label: "45m", bn: "৪৫ মি.", value: { kind: "mins", left: 45 * 60 } },
  { label: "Chapter", bn: "অধ্যায়", value: { kind: "chapter" } },
];

/** Keeps page content clear of the fixed mini player. */
export function AudioSpacer() {
  const { book } = useAudio();
  return book ? <div data-audio-spacer className="h-16" aria-hidden /> : null;
}

export function MiniPlayer() {
  const a = useAudio();
  const [open, setOpen] = useState(false);
  const t = useT();
  const { lang } = useLang();
  if (!a.book) return null;
  const book = getBook(a.book.bookId);
  if (!book) return null;
  const total = totalSecs(a.book);

  return (
    <>
      <div className="fixed inset-x-0 bottom-16 z-30 pb-[env(safe-area-inset-bottom)] lg:bottom-0 lg:pb-0">
        {/* mirrors the app layout so the bar sits over the main column on desktop */}
        <div className="mx-auto flex max-w-6xl">
        <div className="hidden w-60 shrink-0 lg:block" aria-hidden />
        <div className="w-full max-w-2xl px-2 pb-2 lg:px-4 lg:pb-3">
          <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-lg">
            <Progress value={(a.pos / total) * 100} className="h-1 rounded-none" />
            <div className="flex items-center gap-3 px-3 py-2">
              <button
                onClick={() => setOpen(true)}
                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left"
                aria-label={t(`Open player: ${book.title}`, `প্লেয়ার খুলুন: ${book.title}`)}
              >
                <BookCover book={book} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate font-serif">{book.title}</span>
                  <span className="block truncate text-xs text-ink-soft">
                    {a.book.chapters[a.chapter].title} · {fmtTime(a.pos, lang)}
                  </span>
                </span>
              </button>
              <IconButton onClick={() => a.skip(-15)} label={t("Back 15 seconds", "১৫ সেকেন্ড পিছনে")} className="hidden sm:grid">
                <RotateCcw size={18} aria-hidden />
              </IconButton>
              <IconButton
                onClick={a.toggle}
                label={a.playing ? t("Pause", "থামান") : t("Play", "চালান")}
                className="bg-forest text-on-forest shadow-sm hover:bg-forest hover:brightness-110"
              >
                {a.playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}
              </IconButton>
              <IconButton onClick={a.close} label={t("Close player", "প্লেয়ার বন্ধ করুন")} className="text-ink-soft hover:text-ink">
                <X size={18} aria-hidden />
              </IconButton>
            </div>
          </div>
        </div>
        </div>
      </div>
      <FullPlayer open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function FullPlayer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const a = useAudio();
  const toast = useToast();
  const [panel, setPanel] = useState<"chapters" | "bookmarks" | null>(null);
  const t = useT();
  const n = useNum();
  const { lang } = useLang();
  if (!a.book) return null;
  const book = getBook(a.book.bookId);
  if (!book) return null;
  const total = totalSecs(a.book);
  const starts = chapterStarts(a.book);
  const marks = a.bookmarks[a.book.bookId] ?? [];
  const dl = a.downloads[a.book.bookId];
  const sleepLabel =
    a.sleep?.kind === "mins" ? fmtTime(a.sleep.left, lang) : a.sleep?.kind === "chapter" ? t("End of chapter", "অধ্যায় শেষে") : null;

  return (
    <Sheet open={open} onClose={onClose} title={t("Now playing", "এখন চলছে")}>
      <div className="flex flex-col items-center text-center">
        <BookCover book={book} size="lg" />
        <p className="mt-4 break-words font-serif text-2xl">{book.title}</p>
        <p className="text-sm text-ink-soft">{getNarrator(a.book.narrator)?.name}</p>
        <p className="mt-1 text-sm font-medium text-forest">{a.book.chapters[a.chapter].title}</p>
      </div>

      <input
        type="range"
        min={0}
        max={total}
        value={a.pos}
        onChange={(e) => a.seek(Number(e.target.value))}
        aria-label={t("Seek", "সময় বদলান")}
        aria-valuetext={t(`${fmtTime(a.pos)} of ${fmtTime(total)}`, `${fmtTime(total, lang)}-এর ${fmtTime(a.pos, lang)}`)}
        className="mt-6 h-11 w-full cursor-pointer accent-[var(--forest)]"
      />
      <div className="flex justify-between text-xs tabular-nums text-ink-soft">
        <span>{fmtTime(a.pos, lang)}</span>
        <span>-{fmtTime(total - a.pos, lang)}</span>
      </div>

      <div className="mt-3 flex items-center justify-center gap-1 sm:gap-3">
        <IconBtn label={t("Previous chapter", "আগের অধ্যায়")} onClick={() => a.goChapter(a.pos - starts[a.chapter] > 3 ? a.chapter : a.chapter - 1)}>
          <SkipBack size={22} aria-hidden />
        </IconBtn>
        <IconBtn label={t("Back 15 seconds", "১৫ সেকেন্ড পিছনে")} onClick={() => a.skip(-15)}>
          <RotateCcw size={22} aria-hidden />
        </IconBtn>
        <button
          onClick={a.toggle}
          aria-label={a.playing ? t("Pause", "থামান") : t("Play", "চালান")}
          className="grid size-16 shrink-0 place-items-center rounded-full bg-forest text-on-forest shadow-md transition hover:brightness-110 active:scale-95"
        >
          {a.playing ? <Pause size={28} fill="currentColor" aria-hidden /> : <Play size={28} fill="currentColor" aria-hidden />}
        </button>
        <IconBtn label={t("Forward 15 seconds", "১৫ সেকেন্ড সামনে")} onClick={() => a.skip(15)}>
          <RotateCw size={22} aria-hidden />
        </IconBtn>
        <IconBtn label={t("Next chapter", "পরের অধ্যায়")} onClick={() => a.goChapter(a.chapter + 1)}>
          <SkipForward size={22} aria-hidden />
        </IconBtn>
      </div>

      <div className="mt-6">
        <p className="mb-2 text-xs font-medium text-ink-soft">{t("Speed", "গতি")}</p>
        <div role="radiogroup" aria-label={t("Playback speed", "চালানোর গতি")} className="grid grid-cols-5 gap-2">
          {speeds.map((sp) => (
            <Seg key={sp} active={a.speed === sp} onClick={() => a.setSpeed(sp)}>
              {n(sp)}×
            </Seg>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <p className="mb-2 flex items-center gap-1 text-xs font-medium text-ink-soft">
          <Moon size={12} aria-hidden /> {t("Sleep timer", "স্লিপ টাইমার")} {sleepLabel && <span className="ml-auto font-medium text-forest">{sleepLabel}</span>}
        </p>
        <div role="radiogroup" aria-label={t("Sleep timer", "স্লিপ টাইমার")} className="grid grid-cols-5 gap-2">
          {sleeps.map((o) => (
            <Seg
              key={o.label}
              active={o.value === null ? a.sleep === null : o.value.kind === "chapter" ? a.sleep?.kind === "chapter" : false}
              onClick={() => {
                a.setSleep(o.value);
                if (o.value) toast(t(`Sleep timer: ${o.label}`, `স্লিপ টাইমার: ${o.bn}`));
              }}
            >
              {t(o.label, o.bn)}
            </Seg>
          ))}
        </div>
      </div>

      <div className="mt-6 grid grid-cols-3 gap-2 text-sm">
        <ActionBtn onClick={() => { a.addBookmark(); toast(t("Bookmarked", "বুকমার্ক হয়েছে"), "success"); }}>
          <BookmarkPlus size={18} aria-hidden /> {t("Bookmark", "বুকমার্ক")}
        </ActionBtn>
        <ActionBtn onClick={() => setPanel(panel === "chapters" ? null : "chapters")} active={panel === "chapters"} expandable>
          <ChevronDown size={18} aria-hidden className={`transition-transform ${panel === "chapters" ? "rotate-180" : ""}`} /> {t("Chapters", "অধ্যায়")}
        </ActionBtn>
        <ActionBtn
          onClick={() => setPanel(panel === "bookmarks" ? null : "bookmarks")}
          active={panel === "bookmarks"}
          expandable
          label={t(`Bookmarks, ${marks.length}`, `বুকমার্ক, ${n(marks.length)}`)}
        >
          <Bookmark size={18} aria-hidden /> {n(marks.length)}
        </ActionBtn>
      </div>

      {panel === "chapters" && (
        <ol className="mt-3 divide-y divide-line rounded-2xl border border-line">
          {a.book.chapters.map((c, i) => (
            <li key={c.title}>
              <button
                onClick={() => a.goChapter(i)}
                aria-current={i === a.chapter || undefined}
                className="flex min-h-12 w-full items-center gap-3 px-4 text-left transition-colors first:rounded-t-2xl hover:bg-surface-2"
              >
                <span className={`min-w-0 flex-1 ${i === a.chapter ? "font-semibold text-forest" : ""}`}>{c.title}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-soft">{fmtTime(c.secs, lang)}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
      {panel === "bookmarks" && marks.length === 0 && (
        <div className="mt-3">
          <EmptyState compact icon={Bookmark} title={t("No bookmarks", "কোনো বুকমার্ক নেই")} />
        </div>
      )}
      {panel === "bookmarks" && marks.length > 0 && (
        <ul className="mt-3 divide-y divide-line rounded-2xl border border-line">
          {marks.map((m) => (
            <li key={m.at} className="flex items-center gap-2 px-4">
              <button onClick={() => a.seek(m.at)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 text-left hover:text-forest">
                <Bookmark size={16} className="shrink-0 text-gold" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{m.label}</span>
                <span className="shrink-0 text-xs tabular-nums text-ink-soft">{fmtTime(m.at, lang)}</span>
              </button>
              <IconButton
                onClick={() => a.removeBookmark(m.at)}
                label={t(`Remove bookmark at ${fmtTime(m.at)}`, `${fmtTime(m.at, lang)}-এর বুকমার্ক সরান`)}
                className="-mr-2 text-ink-soft hover:text-danger"
              >
                <Trash2 size={16} aria-hidden />
              </IconButton>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6 flex min-h-11 flex-wrap items-center gap-3 border-t border-line pt-4 text-sm">
        {dl === undefined ? (
          <button
            onClick={() => a.download(a.book!.bookId)}
            className="-ml-2 flex min-h-11 items-center gap-2 rounded-full px-2 font-medium text-forest hover:bg-forest-soft"
          >
            <Download size={18} aria-hidden /> {t("Download for offline", "অফলাইনের জন্য ডাউনলোড")}
          </button>
        ) : dl < 100 ? (
          <div role="status" aria-label={t(`Downloading ${dl}%`, `ডাউনলোড হচ্ছে ${n(dl)}%`)} className="flex min-w-0 flex-1 items-center gap-3">
            <Download size={18} className="text-ink-soft" aria-hidden />
            <Progress value={dl} className="flex-1" />
            <span className="w-10 text-right text-xs tabular-nums text-ink-soft">{n(dl)}%</span>
          </div>
        ) : (
          <span className="flex items-center gap-2 text-forest">
            <Check size={18} aria-hidden /> {t("Downloaded", "ডাউনলোড হয়েছে")}
          </span>
        )}
        <Link
          href={audioHref(a.book.bookId)}
          onClick={onClose}
          className="ml-auto inline-flex min-h-11 items-center rounded-full px-2 text-ink-soft underline-offset-4 hover:text-ink hover:underline"
        >
          {t("Details", "বিস্তারিত")}
        </Link>
      </div>
    </Sheet>
  );
}

function IconBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <IconButton onClick={onClick} label={label} className="size-12">
      {children}
    </IconButton>
  );
}

function Seg({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      role="radio"
      aria-checked={active}
      onClick={onClick}
      className={`h-10 rounded-xl border text-sm transition-colors ${
        active ? "border-forest bg-forest-soft font-semibold text-forest" : "border-line-strong/50 hover:border-line-strong hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}

function ActionBtn({
  onClick,
  active,
  expandable,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  expandable?: boolean;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      aria-expanded={expandable ? !!active : undefined}
      aria-label={label}
      className={`flex h-11 items-center justify-center gap-2 rounded-xl border transition-colors ${
        active ? "border-forest bg-forest-soft font-medium text-forest" : "border-line-strong/50 hover:border-line-strong hover:bg-surface-2"
      }`}
    >
      {children}
    </button>
  );
}
