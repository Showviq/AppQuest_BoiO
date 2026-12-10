"use client";

// Quiz (D-027, owner revision): today's quiz only, one attempt, a countdown to the next one
// and the quiz streak. No archive of past quizzes until Pro launches.

import { Brain, Check, ChevronRight, Flame, Sparkles, Trophy } from "lucide-react";
import Link from "next/link";
import { useNum, useT } from "@/components/i18n";
import { Countdown, useDailyQuiz } from "@/components/play/daily-quiz";
import { BackButton, PageTitle, Skeleton, buttonClass } from "@/components/ui";

export default function QuizHome() {
  const t = useT();
  const n = useNum();
  const { ready, quiz, attempt, streak, msToNext } = useDailyQuiz();

  return (
    <>
      <BackButton href="/more" />
      <PageTitle
        action={
          <Link href="/achievements" className={buttonClass("ghost", "sm", "text-forest")}>
            <Trophy size={16} aria-hidden /> {t("Achievements", "অর্জন")}
          </Link>
        }
      >
        {t("Daily quiz", "আজকের কুইজ")}
      </PageTitle>

      {!ready ? (
        <Skeleton className="h-48 w-full rounded-2xl" />
      ) : (
        <section className="stitch rounded-2xl bg-forest p-5 text-on-forest shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm font-medium">
              <Brain size={16} aria-hidden /> {t(quiz.title, quiz.titleBn ?? quiz.title)}
            </p>
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-on-forest/15 px-3 text-sm font-semibold">
              <Flame size={14} aria-hidden /> {n(streak)} <span className="font-normal">{t("day streak", "দিনের ধারা")}</span>
            </span>
          </div>
          {attempt ? (
            <>
              <p className="mt-4 flex items-center gap-2 font-serif text-3xl">
                <Check size={26} aria-hidden /> {n(attempt.score)}/{n(attempt.total)}
              </p>
              <p className="mt-1 text-sm">{t("Done for today. Next quiz in", "আজকের কুইজ শেষ। পরের কুইজ")}</p>
              <p className="font-display text-2xl font-extrabold">
                <Countdown ms={msToNext} />
              </p>
            </>
          ) : (
            <>
              <p className="mt-3 font-serif text-2xl">{t(`${quiz.questions.length} questions`, `${n(quiz.questions.length)}টি প্রশ্ন`)}</p>
              <p className="mt-1 text-sm opacity-90">{t("One try. A new quiz every day.", "একবারই খেলা যাবে। প্রতিদিন নতুন কুইজ।")}</p>
              <Link
                href="/quiz/daily"
                className="mt-4 inline-flex h-11 items-center rounded-full bg-on-forest px-5 font-semibold text-forest shadow-sm transition hover:brightness-95"
              >
                {t(`Play · +${quiz.xp} XP`, `খেলুন · +${n(quiz.xp)} XP`)}
              </Link>
              <p className="mt-3 text-xs opacity-90">
                {t("Ends in", "শেষ হবে")} <Countdown ms={msToNext} />
              </p>
            </>
          )}
        </section>
      )}

      <Link href="/quiz/which-character" className="card-hover mt-3 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs">
        <Sparkles size={20} className="shrink-0 text-gold" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{t("Which character are you?", "আপনি কোন চরিত্র?")}</span>
        <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
      </Link>
    </>
  );
}
