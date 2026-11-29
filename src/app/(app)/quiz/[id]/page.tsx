"use client";

import { notFound, useParams } from "next/navigation";
import { useT } from "@/components/i18n";
import { MatchQuiz } from "@/components/play/match-quiz";
import { QuizRunner } from "@/components/play/quiz-runner";
import { BackButton, PageTitle } from "@/components/ui";
import { getQuiz } from "@/lib/mock/fandom";

export default function QuizPage() {
  const { id } = useParams<{ id: string }>();
  const t = useT();

  if (id === "which-character") {
    return (
      <>
        <BackButton href="/quiz" />
        <PageTitle>{t("Which character are you?", "আপনি কোন চরিত্র?")}</PageTitle>
        <MatchQuiz />
      </>
    );
  }

  const quiz = getQuiz(id);
  if (!quiz) notFound();

  return (
    <>
      <BackButton href="/quiz" />
      <PageTitle>{t(quiz.title, quiz.titleBn ?? quiz.title)}</PageTitle>
      <QuizRunner key={quiz.id} quiz={quiz} />
    </>
  );
}
