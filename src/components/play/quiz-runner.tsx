"use client";

import { Check, RotateCcw, Timer, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookCover } from "@/components/book-cover";
import { useLang, useNum, useT } from "@/components/i18n";
import { Button, Progress, Switch, buttonClass, field } from "@/components/ui";
import { getBook } from "@/lib/mock-data";
import type { Question, Quiz } from "@/lib/mock/fandom";

type Phase = "intro" | "play" | "done";

function isCorrect(q: Question, a: number | boolean | string): boolean {
  switch (q.kind) {
    case "tf":
      return a === q.answer;
    case "fill":
      return typeof a === "string" && q.answer.includes(a.trim().toLowerCase());
    default:
      return a === q.answer;
  }
}

function correctText(q: Question, bn = false) {
  switch (q.kind) {
    case "tf":
      return q.answer ? (bn ? "সত্য" : "True") : bn ? "মিথ্যা" : "False";
    case "fill":
      return q.answer[0];
    case "quote":
      return getBook(q.options[q.answer])?.title ?? "";
    default:
      return (bn && q.optionsBn?.[q.answer]) || q.options[q.answer];
  }
}

const kindLabel: Record<Question["kind"], [string, string]> = {
  mcq: ["Multiple choice", "বহুনির্বাচনী"],
  tf: ["True or false", "সত্য না মিথ্যা"],
  fill: ["Fill in the blank", "শূন্যস্থান পূরণ"],
  quote: ["Match the quote", "উক্তি মেলান"],
  image: ["Picture", "ছবি"],
};

/** `once`: a single attempt (the daily quiz), so no retry; `onFinish` records the score. */
export function QuizRunner({ quiz, once, onFinish }: { quiz: Quiz; once?: boolean; onFinish?: (score: number, total: number) => void }) {
  const [phase, setPhase] = useState<Phase>("intro");
  const [timed, setTimed] = useState(true);
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | boolean | string | null>(null);
  const [text, setText] = useState("");
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(quiz.seconds);
  const t = useT();
  const n = useNum();
  const bn = useLang().lang === "bn";

  const q = quiz.questions[i];
  const answered = picked !== null;

  // Per-question countdown; time-out counts as a wrong answer.
  useEffect(() => {
    if (phase !== "play" || !timed || answered) return;
    if (left <= 0) {
      setPicked("__timeout__");
      return;
    }
    const timer = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, timed, answered, left]);

  const answer = (a: number | boolean | string) => {
    if (answered) return;
    setPicked(a);
    if (isCorrect(q, a)) setScore((s) => s + 1);
  };

  const next = () => {
    if (i === quiz.questions.length - 1) {
      onFinish?.(score, quiz.questions.length);
      return setPhase("done");
    }
    setI(i + 1);
    setPicked(null);
    setText("");
    setLeft(quiz.seconds);
  };

  const restart = () => {
    setI(0);
    setPicked(null);
    setText("");
    setScore(0);
    setLeft(quiz.seconds);
    setPhase("play");
  };

  if (phase === "intro") {
    return (
      <div className="mt-4 rounded-2xl border border-line bg-surface p-5 shadow-xs">
        <p className="text-ink-soft">
          {t(`${quiz.questions.length} questions · +${quiz.xp} XP`, `${n(quiz.questions.length)}টি প্রশ্ন · +${n(quiz.xp)} XP`)}
        </p>
        <Switch
          checked={timed}
          onChange={setTimed}
          label={
            <span className="flex items-center gap-2">
              <Timer size={16} aria-hidden /> {t(`Timed · ${quiz.seconds}s each`, `সময় বাঁধা · প্রতিটি ${n(quiz.seconds)} সেকেন্ড`)}
            </span>
          }
        />
        <Button size="lg" className="mt-4 w-full" onClick={restart}>
          {t("Start", "শুরু করুন")}
        </Button>
      </div>
    );
  }

  if (phase === "done") {
    const pct = score / quiz.questions.length;
    const xp = Math.round(quiz.xp * pct);
    return (
      <div role="status" className="mt-6 flex flex-col items-center text-center">
        <div className="grid size-24 place-items-center rounded-full bg-forest-soft text-forest">
          <Trophy size={40} aria-hidden />
        </div>
        <p className="mt-4 text-4xl font-semibold tabular-nums">
          {n(score)}/{n(quiz.questions.length)}
        </p>
        <p className="mt-1 text-lg font-semibold text-gold">+{n(xp)} XP</p>
        {once ? (
          <Link href="/quiz" className={buttonClass("primary", "md", "mt-8 w-full")}>
            {t("Done", "হয়েছে")}
          </Link>
        ) : (
          <div className="mt-8 grid w-full grid-cols-2 gap-3">
            <Button variant="outline" onClick={restart}>
              <RotateCcw size={18} aria-hidden /> {t("Retry", "আবার চেষ্টা")}
            </Button>
            <Link href="/quiz" className={buttonClass("primary", "md")}>
              {t("More quizzes", "আরও কুইজ")}
            </Link>
          </div>
        )}
      </div>
    );
  }

  const optionClass = (correct: boolean, chosen: boolean) =>
    `flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left transition-colors ${
      !answered
        ? "border-line-strong/50 bg-surface hover:border-forest hover:bg-forest-soft active:scale-[0.99]"
        : correct
          ? "border-forest bg-forest-soft font-medium text-forest"
          : chosen
            ? "border-danger bg-danger-soft text-danger"
            : "border-line text-ink-soft"
    }`;

  const mark = (correct: boolean, chosen: boolean) =>
    answered && correct ? (
      <>
        <Check size={18} className="shrink-0" aria-hidden />
        <span className="sr-only">{t("Correct answer", "সঠিক উত্তর")}</span>
      </>
    ) : answered && chosen ? (
      <>
        <X size={18} className="shrink-0" aria-hidden />
        <span className="sr-only">{t("Your answer", "আপনার উত্তর")}</span>
      </>
    ) : null;

  const options = (labels: string[]) => (
    <ul className="mt-4 flex flex-col gap-2">
      {labels.map((label, k) => {
        const correct = "answer" in q && q.answer === k;
        return (
          <li key={label}>
            <button className={optionClass(correct, picked === k)} onClick={() => answer(k)} disabled={answered}>
              <span className="min-w-0">{label}</span>
              {mark(correct, picked === k)}
            </button>
          </li>
        );
      })}
    </ul>
  );

  const good = answered && picked !== "__timeout__" && isCorrect(q, picked);

  return (
    <div className="mt-2">
      <div className="flex items-center justify-between gap-3 text-sm text-ink-soft">
        <span className="tabular-nums">
          {n(i + 1)}/{n(quiz.questions.length)} · {t(...kindLabel[q.kind])}
        </span>
        {timed && (
          <span className={`flex items-center gap-1 tabular-nums ${left <= 5 ? "font-semibold text-danger" : ""}`}>
            <Timer size={14} aria-hidden /> {t(`${left}s`, `${n(left)} সে.`)}
          </span>
        )}
      </div>
      <Progress value={timed ? (left / quiz.seconds) * 100 : ((i + 1) / quiz.questions.length) * 100} className="mt-2" />

      <div className="mt-6">
        {q.kind === "quote" ? (
          <>
            <p className="text-sm text-ink-soft">{t("Which book is this from?", "এটি কোন বইয়ের?")}</p>
            <blockquote className="mt-2 border-l-2 border-gold pl-3 font-serif text-xl leading-relaxed">“{t(q.quote, q.quoteBn ?? q.quote)}”</blockquote>
            {options(q.options.map((id) => getBook(id)?.title ?? id))}
          </>
        ) : q.kind === "image" ? (
          <>
            {getBook(q.bookId) && (
              <div className="flex justify-center">
                <BookCover book={getBook(q.bookId)!} />
              </div>
            )}
            <h2 className="mt-4 text-xl font-medium">{t(q.q, q.qBn ?? q.q)}</h2>
            {options(bn && q.optionsBn ? q.optionsBn : q.options)}
          </>
        ) : (
          <>
            <h2 className="text-xl font-medium">{t(q.q, q.qBn ?? q.q)}</h2>
            {q.kind === "mcq" && options(bn && q.optionsBn ? q.optionsBn : q.options)}
            {q.kind === "tf" && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                {[true, false].map((v) => (
                  <button
                    key={String(v)}
                    className={`${optionClass(q.answer === v, picked === v)} justify-center`}
                    onClick={() => answer(v)}
                    disabled={answered}
                  >
                    {v ? t("True", "সত্য") : t("False", "মিথ্যা")}
                    {mark(q.answer === v, picked === v)}
                  </button>
                ))}
              </div>
            )}
            {q.kind === "fill" && (
              <form
                className="mt-4 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (text.trim()) answer(text);
                }}
              >
                <input
                  className={`${field} min-w-0`}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  disabled={answered}
                  aria-label={t("Answer", "উত্তর")}
                  autoComplete="off"
                  autoCapitalize="off"
                  enterKeyHint="done"
                  autoFocus
                />
                <Button type="submit" className="h-12 shrink-0" disabled={answered || !text.trim()}>
                  {t("OK", "ঠিক আছে")}
                </Button>
              </form>
            )}
          </>
        )}
      </div>

      {answered && (
        <div
          className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 ${good ? "bg-forest-soft" : "bg-danger-soft"}`}
          role="status"
        >
          <span className={`flex min-w-0 items-center gap-2 font-semibold ${good ? "text-forest" : "text-danger"}`}>
            {good ? <Check size={18} className="shrink-0" aria-hidden /> : <X size={18} className="shrink-0" aria-hidden />}
            {good ? t("Correct", "সঠিক") : picked === "__timeout__" ? `${t("Time's up", "সময় শেষ")} · ${correctText(q, bn)}` : correctText(q, bn)}
          </span>
          <Button onClick={next} autoFocus>
            {i === quiz.questions.length - 1 ? t("Finish", "শেষ") : t("Next", "পরের")}
          </Button>
        </div>
      )}
    </div>
  );
}
