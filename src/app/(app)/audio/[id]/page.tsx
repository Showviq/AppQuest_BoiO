"use client";

// One audiobook hosted by us (D-115: only such a recording is a title of its own), linked to the original work, with its own rating and
// reviews. Other recordings of the same work are listed below.

import { By } from "@/components/names";
import { BookOpen, Check, Clock, Download, Headphones, Pause, PenLine, Play } from "lucide-react";
import Link from "@/components/link";
import { notFound, useParams } from "next/navigation";
import { useState } from "react";
import { audioRating, reviewsOf, useAudioReviews } from "@/components/audio/audio-reviews";
import { AudioRow } from "@/components/audio/audio-row";
import { useAudio } from "@/components/audio/audio-store";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { useMyAvatar } from "@/components/me-store";
import { Sheet } from "@/components/sheet";
import { StarInput, Stars } from "@/components/stars";
import { useToast } from "@/components/toast";
import { Accordion, Avatar, BackButton, Badge, Button, Counter, Field, Progress, textareaField } from "@/components/ui";
import { REVIEW_MAX, fits } from "@/lib/limits";
import { bookHref } from "@/lib/links";
import { getBook } from "@/lib/mock-data";
import { audiobooksFor, chapterStarts, fmtDuration, fmtTime, getAudiobook, getNarrator, relationLabel, totalSecs } from "@/lib/mock/audio";
import { nameOf, useWhos } from "@/components/social/readers-store";

export default function AudiobookPage() {
  const { id } = useParams<{ id: string }>();
  const ab = getAudiobook(decodeURIComponent(id));
  const book = ab ? getBook(ab.bookId) : undefined;
  const a = useAudio();
  const t = useT();
  const n = useNum();
  const toast = useToast();
  const { lang } = useLang();
  const { mine, save } = useAudioReviews();
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const myAvatar = useMyAvatar();
  useWhos(ab ? reviewsOf(ab.id).map((r) => r.handle) : []);
  if (!ab || !book) notFound();

  const narrator = getNarrator(ab.narrator)!;
  const total = totalSecs(ab);
  const starts = chapterStarts(ab);
  const isCurrent = a.audioId === ab.id;
  const pos = isCurrent ? a.pos : a.resume[ab.id] ?? 0;
  const dl = a.downloads[ab.id];
  const my = mine[ab.id];
  const rating = audioRating(ab, my);
  const others = audiobooksFor(ab.bookId).filter((x) => x.id !== ab.id);
  const reviews = reviewsOf(ab.id);

  return (
    <>
      <BackButton href="/audio" />
      <div className="flex flex-col items-center text-center">
        <div className="relative">
          <BookCover book={book} size="lg" />
          <span className="absolute -bottom-2 -right-2 grid size-10 place-items-center rounded-full bg-lime text-on-lime shadow-md" aria-hidden>
            <Headphones size={18} />
          </span>
        </div>
        <h1 className="mt-6 break-words font-serif text-3xl leading-tight">{book.title}</h1>
        <p className="text-ink-soft"><By b={book} /></p>
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <Badge tone="forest">
            <Headphones size={12} aria-hidden /> {t("Audiobook", "অডিওবুক")}
          </Badge>
          <Badge>{t(...relationLabel[ab.relation])}</Badge>
          <Badge>{ab.lang === "bn" ? t("Bangla", "বাংলা") : t("English", "ইংরেজি")}</Badge>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-sm text-ink-soft">
          <span className="flex items-center gap-1">
            <Clock size={14} aria-hidden /> <span className="sr-only">{t("Length", "দৈর্ঘ্য")}</span> {fmtDuration(total, lang)}
          </span>
          <span className="flex items-center gap-1">
            <Headphones size={14} aria-hidden /> {t(`${(ab.listeners / 1000).toFixed(1)}k`, `${n((ab.listeners / 1000).toFixed(1))} হাজার`)}
            <span className="sr-only">{t("listeners", "শ্রোতা")}</span>
          </span>
          <span className="flex items-center gap-1">
            <Stars value={rating.avg} size={12} /> <span className="tabular-nums">{n(rating.avg)}</span>
            <span className="tabular-nums">({n(rating.count)})</span>
          </span>
        </div>
        <Link href={bookHref(ab.bookId)} className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-forest hover:bg-surface-2">
          <BookOpen size={15} aria-hidden /> {t("The book", "মূল বই")}
        </Link>
      </div>

      {pos > 0 && (
        <div className="mt-4 flex items-center gap-3 text-xs text-ink-soft">
          <Progress value={(pos / total) * 100} className="flex-1" />
          <span className="tabular-nums">
            {fmtTime(pos, lang)} / {fmtTime(total, lang)}
          </span>
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-3">
        <Button onClick={() => (isCurrent ? a.toggle() : a.play(ab.id))}>
          {isCurrent && a.playing ? <Pause size={18} aria-hidden /> : <Play size={18} aria-hidden />}
          {isCurrent && a.playing ? t("Pause", "থামান") : pos > 0 ? t("Resume", "আবার শুরু") : t("Play", "চালান")}
        </Button>
        {dl === undefined ? (
          <Button variant="outline" onClick={() => a.download(ab.id)}>
            <Download size={18} aria-hidden /> {t("Download", "ডাউনলোড")}
          </Button>
        ) : dl < 100 ? (
          <div role="status" className="flex min-h-11 items-center gap-2 rounded-full border border-line px-4" aria-label={t(`Downloading ${dl}%`, `ডাউনলোড হচ্ছে ${n(dl)}%`)}>
            <Progress value={dl} className="flex-1" />
            <span className="text-xs tabular-nums text-ink-soft">{n(dl)}%</span>
          </div>
        ) : (
          <Button variant="outline" disabled>
            <Check size={18} aria-hidden /> {t("Offline", "অফলাইনে আছে")}
          </Button>
        )}
      </div>

      {/* My rating: this recording, not the book. */}
      <section aria-label={t("Your rating", "আপনার রেটিং")} className="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <span className="text-xs font-semibold uppercase tracking-wide text-ink-soft">
          {my?.rating ? t("Rated", "রেটিং দিয়েছেন") : t("Rate this recording", "এই রেকর্ডিং রেট করুন")}
        </span>
        <StarInput
          value={my?.rating ?? 0}
          onChange={(v) => save(ab.id, v === my?.rating ? null : { rating: v, text: my?.text, date: new Date().toISOString().slice(0, 10) })}
        />
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            setDraft(my?.text ?? "");
            setWriting(true);
          }}
        >
          <PenLine size={15} aria-hidden /> {my?.text ? t("Edit review", "রিভিউ বদলান") : t("Review", "রিভিউ")}
        </Button>
      </section>

      <div className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <Avatar name={narrator.name} />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-ink-soft">{t("Narrated by", "কণ্ঠে")}</p>
          <p className="font-medium">{narrator.name}</p>
          <p className="text-sm text-ink-soft">
            {lang === "bn" ? narrator.bioBn ?? narrator.bio : narrator.bio} · {ab.label} · {n(ab.year)}
          </p>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-line bg-surface px-4 shadow-xs">
        <Accordion title={t("Chapters", "অধ্যায়")} meta={n(ab.chapters.length)} defaultOpen>
          <ol className="-mx-1 flex flex-col">
            {ab.chapters.map((c, i) => {
              const active = isCurrent && a.chapter === i;
              return (
                <li key={c.title}>
                  <button
                    onClick={() => a.play(ab.id, starts[i])}
                    aria-current={active || undefined}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-2 ${
                      active ? "bg-forest-soft" : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 text-xs tabular-nums text-ink-soft">{n(i + 1)}</span>
                    <span className={`min-w-0 flex-1 ${active ? "font-semibold text-forest" : "text-ink"}`}>{c.title}</span>
                    {active && a.playing ? (
                      <Pause size={14} className="shrink-0 text-forest" aria-hidden />
                    ) : (
                      <Play size={14} className="shrink-0" aria-hidden />
                    )}
                    <span className="w-12 shrink-0 text-right text-xs tabular-nums">{fmtTime(c.secs, lang)}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Accordion>
        {book.blurb && (
          <Accordion title={t("About", "বিবরণ")}>
            <p className="font-serif text-ink">{book.blurb}</p>
          </Accordion>
        )}
      </div>

      <section aria-labelledby="ab-rev" className="mt-8">
        <h2 id="ab-rev" className="mb-2 font-display text-lg font-bold">
          {t("Reviews", "রিভিউ")} <span className="text-sm font-medium text-ink-soft">{n(reviews.length + (my?.text ? 1 : 0))}</span>
        </h2>
        {reviews.length === 0 && !my?.text ? (
          <p className="text-sm text-ink-soft">{t("No reviews yet", "এখনো রিভিউ নেই")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {[...(my?.text ? [{ id: "me", handle: "me", rating: my.rating, text: my.text, date: my.date }] : []), ...reviews].map((r) => (
              <li key={r.id} className="flex gap-3 py-3">
                <Avatar name={r.handle === "me" ? t("You", "আপনি") : nameOf(r.handle)} src={r.handle === "me" ? myAvatar : undefined} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{r.handle === "me" ? t("You", "আপনি") : nameOf(r.handle)}</b>
                    {r.rating > 0 && <Stars value={r.rating} size={12} />}
                  </p>
                  {r.text && <p className="mt-0.5 break-words font-serif">{r.text}</p>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {others.length > 0 && (
        <section aria-labelledby="ab-other" className="mt-8">
          <h2 id="ab-other" className="mb-2 font-display text-lg font-bold">
            {t("Other recordings", "অন্য রেকর্ডিং")}
          </h2>
          <ul className="divide-y divide-line">
            {others.map((o) => (
              <li key={o.id}>
                <AudioRow audioId={o.id} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <Sheet open={writing} onClose={() => setWriting(false)} title={t("Review this recording", "রেকর্ডিংয়ের রিভিউ")}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(ab.id, { rating: my?.rating ?? 0, text: draft.trim() || undefined, date: new Date().toISOString().slice(0, 10) });
            setWriting(false);
            toast(t("Saved", "সংরক্ষিত"), "success");
          }}
        >
          <Field label={t("Review", "রিভিউ")} aside={<Counter value={draft} max={REVIEW_MAX} />}>
            {(f) => <textarea {...f} value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={REVIEW_MAX} rows={5} className={textareaField} />}
          </Field>
          <Button type="submit" className="mt-4 w-full" disabled={!fits(draft, REVIEW_MAX)}>
            {t("Save", "সংরক্ষণ")}
          </Button>
        </form>
      </Sheet>
    </>
  );
}
