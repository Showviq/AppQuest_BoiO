"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useNum, useT } from "@/components/i18n";
import { useDailyQuiz } from "@/components/play/daily-quiz";
import { MatchQuiz } from "@/components/play/match-quiz";
import { QuizRunner } from "@/components/play/quiz-runner";
import { BackButton, PageTitle, Skeleton, buttonClass } from "@/components/ui";

export default function QuizPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();
  const n = useNum();
  const daily = useDailyQuiz();
  const quiz = daily.quiz;

  if (id === "which-character") {
    return (
      <>
        <BackButton href="/quiz" />
        <PageTitle>{t("Which character are you?", "আপনি কোন চরিত্র?")}</PageTitle>
        <MatchQuiz />
      </>
    );
  }

  // Only today's quiz is playable; past quizzes stay hidden until Pro (owner decision).
  if (id !== "daily") notFound();

  return (
    <>
      <BackButton href="/quiz" />
      <PageTitle>{t(quiz.title, quiz.titleBn ?? quiz.title)}</PageTitle>
      {!daily.ready ? (
        <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
      ) : daily.attempt ? (
        <div className="mt-6 flex flex-col items-center text-center">
          <span className="grid size-20 place-items-center rounded-full bg-forest-soft text-forest">
            <Check size={36} aria-hidden />
          </span>
          <p className="mt-4 text-3xl font-semibold tabular-nums">
            {n(daily.attempt.score)}/{n(daily.attempt.total)}
          </p>
          <p className="mt-1 text-ink-soft">{t("You've played today. Come back tomorrow.", "আজ খেলা হয়ে গেছে। কাল আবার আসুন।")}</p>
          <Link href="/quiz" className={buttonClass("primary", "md", "mt-6")}>
            {t("Back to quiz", "কুইজে ফিরুন")}
          </Link>
        </div>
      ) : (
        <QuizRunner key={quiz.title} quiz={quiz} once onFinish={daily.record} />
      )}
    </>
  );
}
