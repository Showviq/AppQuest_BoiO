"use client";

// Home top (D-027, docs/10 §5.1): the Today card (greeting, streak, today's quiz, A reader
// highlighted) and the Continue row (Reading with progress, audiobook resume; tap = + sheet on Progress).

import { Brain, Check, Flame, Headphones, Play } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { openAdd } from "@/components/add-sheet";
import { useAudio } from "@/components/audio/audio-store";
import { BookCover } from "@/components/book-cover";
import { useNum, useT } from "@/components/i18n";
import { StillReadingPrompt } from "@/components/library/not-finished-notice";
import { readingStreak, useLibrary } from "@/components/library-store";
import { Countdown, useDailyQuiz } from "@/components/play/daily-quiz";
import { Avatar, Rail } from "@/components/ui";
import { type Book, getBook } from "@/lib/mock-data";
import { getAudiobook } from "@/lib/mock/audio";
import { highlightHref } from "@/components/highlights/highlight-ui";
import { useVisibleHighlights } from "@/components/highlights/highlights-store";
import { dayNumber } from "@/lib/dates";
import { getPerson } from "@/lib/mock/people";

function useGreeting() {
  const t = useT();
  // Client clock only (avoids a server/browser mismatch around the hour).
  const [h, setH] = useState<number | null>(null);
  useEffect(() => setH(new Date().getHours()), []);
  if (h === null) return t("Welcome", "স্বাগতম");
  if (h >= 5 && h < 12) return t("Good morning", "শুভ সকাল");
  if (h >= 12 && h < 17) return t("Good afternoon", "শুভ দুপুর");
  if (h >= 17 && h < 21) return t("Good evening", "শুভ সন্ধ্যা");
  return t("Good night", "শুভ রাত্রি");
}

export function TodayCard() {
  const t = useT();
  const n = useNum();
  const greeting = useGreeting();
  const { library } = useLibrary();
  const quiz = useDailyQuiz();
  const streak = readingStreak(library);

  return (
    <section aria-labelledby="h-today" className="stitch relative overflow-hidden rounded-3xl bg-forest p-5 text-on-forest shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="h-today" className="font-display text-2xl font-extrabold tracking-tight">
          {greeting}
        </h2>
        {streak > 0 && (
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-on-forest/15 px-3 text-sm font-semibold">
            <Flame size={14} aria-hidden /> {n(streak)} <span className="font-normal">{t("day streak", "দিনের ধারা")}</span>
          </span>
        )}
      </div>

      <ReaderHighlight />

      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-on-forest/10 px-3 py-2.5 text-sm">
        <Brain size={18} className="shrink-0" aria-hidden />
        {!quiz.ready ? (
          <span className="flex-1">{t("Today's quiz", "আজকের কুইজ")}</span>
        ) : quiz.attempt ? (
          <>
            <span className="flex-1">
              {t("Today's quiz", "আজকের কুইজ")} <Check size={14} className="inline" aria-label={t("done", "শেষ")} /> {n(quiz.attempt.score)}/{n(quiz.attempt.total)}
            </span>
            <span className="text-xs opacity-90">
              {t("Next in", "পরেরটি")} <Countdown ms={quiz.msToNext} />
            </span>
          </>
        ) : (
          <>
            <span className="flex-1">
              {t("Today's quiz", "আজকের কুইজ")} · {t(`${quiz.quiz.questions.length} questions`, `${n(quiz.quiz.questions.length)}টি প্রশ্ন`)}
            </span>
            <Link href="/quiz/daily" className="inline-flex h-9 items-center rounded-full bg-on-forest px-4 font-semibold text-forest hover:brightness-95">
              {t("Play", "খেলুন")}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

/**
 * "A reader highlighted": one public highlight by another reader, the same all day (picked by
 * the Bangladesh date, so server and browser agree). Spoilers are skipped. Opens its page.
 */
function ReaderHighlight() {
  const t = useT();
  const n = useNum();
  const { others } = useVisibleHighlights();
  const pool = others.filter((h) => !h.spoiler).sort((a, b) => a.id.localeCompare(b.id));
  if (!pool.length) return null;
  const h = pool[dayNumber() % pool.length];
  const book = getBook(h.bookId);
  const who = getPerson(h.handle)?.name ?? h.handle;
  return (
    <Link href={highlightHref(h)} className="page-paper mt-4 block px-4 pb-3 pt-4 transition-transform hover:-translate-y-0.5">
      <span className="flex items-center gap-2 text-2xs font-semibold uppercase tracking-wider text-ink-soft">
        <Avatar name={who} size="sm" />
        <span className="min-w-0">
          <span className="block truncate normal-case tracking-normal text-xs text-ink">{who}</span>
          {t("A reader highlighted", "পাঠকের হাইলাইট")}
        </span>
      </span>
      <blockquote className="mt-2 line-clamp-4 font-serif text-lg leading-[2rem] text-ink">{h.text}</blockquote>
      {book && (
        <span className="mt-1 block text-right font-serif text-sm text-forest">
          — {book.title}
          {h.page ? <span className="text-ink-soft"> · {t("p.", "পৃ.")} {n(h.page)}</span> : null}
        </span>
      )}
    </Link>
  );
}

/** Books in Reading with progress, plus the audiobook to resume. */
export function ContinueRow() {
  const t = useT();
  const n = useNum();
  const { library } = useLibrary();
  const audio = useAudio();
  const reading = Object.entries(library)
    .filter(([, e]) => e.shelf === "reading")
    .sort(([, a], [, b]) => b.updated - a.updated)
    .map(([id, e]) => ({ book: getBook(id), page: e.page ?? 0 }))
    .filter((x): x is { book: Book; page: number } => Boolean(x.book));
  const ab = audio.audioId ? getAudiobook(audio.audioId) : undefined;
  const abBook = ab ? getBook(ab.bookId) : undefined;
  if (!reading.length && !ab) return <StillReadingPrompt />;

  return (
    <section aria-labelledby="h-continue">
      <h2 id="h-continue" className="mb-2 text-xs font-semibold uppercase tracking-wider text-ink-soft">
        {t("Continue", "চালিয়ে যান")}
      </h2>
      <Rail bleed={false} className="gap-3 pb-1" label={t("Continue", "চালিয়ে যান")}>
        {reading.map(({ book, page }) => {
          const pct = book.pages ? Math.round((page / book.pages) * 100) : 0;
          return (
            <li key={book.id} className="w-60 shrink-0">
              <button
                type="button"
                onClick={() => openAdd("progress", book.id)}
                className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left shadow-xs transition-colors hover:border-line-strong"
                aria-label={t(`Update progress: ${book.title}, ${pct}%`, `অগ্রগতি: ${book.title}, ${n(pct)}%`)}
              >
                <span className="w-10 shrink-0">
                  <BookCover book={book} size="sm" fill />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-serif">{book.title}</span>
                  <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                    <span className="block h-full rounded-full bg-forest" style={{ width: `${pct}%` }} />
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-ink-soft">
                    {t("p.", "পৃ.")} {n(page)} / {n(book.pages)} · {n(pct)}%
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {ab && abBook && (
          <li className="w-60 shrink-0">
            <button
              type="button"
              onClick={() => (audio.playing ? undefined : audio.play(ab.id))}
              className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left shadow-xs transition-colors hover:border-line-strong"
            >
              <span className="relative w-10 shrink-0">
                <BookCover book={abBook} size="sm" fill />
                <span className="absolute -bottom-1 -right-1 grid size-6 place-items-center rounded-full bg-lime text-on-lime shadow">
                  <Play size={12} fill="currentColor" aria-hidden />
                </span>
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-xs text-ink-soft">
                  <Headphones size={12} aria-hidden /> {audio.playing ? t("Playing", "চলছে") : t("Resume", "আবার শুনুন")}
                </span>
                <span className="block truncate font-serif">{abBook.title}</span>
              </span>
            </button>
          </li>
        )}
      </Rail>
      <StillReadingPrompt className="mt-3" />
    </section>
  );
}
