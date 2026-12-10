"use client";

import { Headphones, Play } from "lucide-react";
import Link from "next/link";
import { useAudio } from "@/components/audio/audio-store";
import { useLang, useT } from "@/components/i18n";
import { BookCover } from "@/components/book-cover";
import { Avatar, BackButton, IconButton, PageTitle, Progress, SectionHead, Rail } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import { audiobooks, fmtDuration, getNarrator, narrators, relationLabel, totalSecs } from "@/lib/mock/audio";
import { audioHref } from "@/lib/links";

export default function AudioHome() {
  const a = useAudio();
  const t = useT();
  const { lang } = useLang();
  const continuing = audiobooks.filter((b) => (a.resume[b.id] ?? 0) > 0);
  const popular = [...audiobooks].sort((x, y) => y.listeners - x.listeners);

  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Audiobooks", "অডিওবুক")}</PageTitle>

      {continuing.length > 0 && (
        <section className="mb-8">
          <SectionHead title={t("Continue listening", "শোনা চালিয়ে যান")} />
          <ul className="flex flex-col gap-3">
            {continuing.map((ab) => {
              const book = getBook(ab.bookId)!;
              const pos = a.resume[ab.id] ?? 0;
              const total = totalSecs(ab);
              return (
                <li key={ab.id} className="card-hover flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs">
                  <Link href={audioHref(ab.id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl">
                    <BookCover book={book} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-serif">{book.title}</span>
                      <span className="block text-xs text-ink-soft">{t(`${fmtDuration(total - pos)} left`, `${fmtDuration(total - pos, lang)} বাকি`)}</span>
                      <Progress value={(pos / total) * 100} className="mt-2" />
                    </span>
                  </Link>
                  <IconButton
                    onClick={() => a.play(ab.id)}
                    label={t(`Play ${book.title}`, `${book.title} চালান`)}
                    className="bg-forest text-on-forest shadow-sm hover:bg-forest hover:brightness-110"
                  >
                    <Play size={18} fill="currentColor" aria-hidden />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mb-8">
        <SectionHead title={t("Popular", "জনপ্রিয়")} />
        <Rail className="gap-4 pb-3 pt-1">
          {popular.map((ab) => {
            const book = getBook(ab.bookId)!;
            return (
              <li key={ab.id} className="w-28 shrink-0">
                <Link href={audioHref(ab.id)} className="group block rounded-lg">
                  <BookCover book={book} />
                  <p className="mt-2 line-clamp-1 font-serif text-sm group-hover:underline underline-offset-4">{book.title}</p>
                  <p className="flex items-center gap-1 text-xs text-ink-soft">
                    <Headphones size={11} aria-hidden /> {fmtDuration(totalSecs(ab), lang)}
                  </p>
                  <p className="truncate text-xs text-ink-soft">
                    {getNarrator(ab.narrator)?.name} · {t(...relationLabel[ab.relation])}
                  </p>
                </Link>
              </li>
            );
          })}
        </Rail>
      </section>

      <section>
        <SectionHead title={t("Narrators", "কণ্ঠশিল্পী")} />
        <ul className="divide-y divide-line">
          {narrators.map((n) => {
            const theirs = audiobooks.filter((ab) => ab.narrator === n.id);
            return (
              <li key={n.id} className="py-4">
                <div className="flex items-center gap-3">
                  <Avatar name={n.name} />
                  <div className="min-w-0">
                    <p className="font-medium">{n.name}</p>
                    <p className="text-sm text-ink-soft">{lang === "bn" ? n.bioBn ?? n.bio : n.bio}</p>
                  </div>
                </div>
                <ul className="mt-3 flex flex-wrap gap-3">
                  {theirs.map((ab) => (
                    <li key={ab.id}>
                      <Link
                        href={audioHref(ab.id)}
                        aria-label={getBook(ab.bookId)!.title}
                        className="block rounded-lg transition-opacity hover:opacity-85"
                      >
                        <BookCover book={getBook(ab.bookId)!} size="sm" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </section>
      <p className="mt-8 text-center text-xs text-ink-soft">{t("Demo · no audio files", "ডেমো · অডিও ফাইল নেই")}</p>
    </>
  );
}
