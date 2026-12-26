"use client";

import { ArrowLeft, RotateCcw, Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Emblem } from "@/components/characters/emblem";
import { CharacterDot } from "@/components/characters/parts";
import { useNum, useT } from "@/components/i18n";
import { useShareLink } from "@/components/share-link";
import { BackButton, Button, PageTitle, Progress, Spinner, buttonClass } from "@/components/ui";
import { type Match, QUESTIONS } from "@/lib/character-quiz";
import { type Character, TRAITS, characterHref, getCharacter, writerOf } from "@/lib/characters";

/** "Which character are you?": ten questions, then who the server says that is. Nothing is saved. */
export function CharacterQuiz() {
  const t = useT();
  const num = useNum();
  const [answers, setAnswers] = useState("");
  const [found, setFound] = useState<Match | "failed" | null>(null);
  const ask = (a: string) => {
    setFound(null);
    fetch(`/api/characters/match?a=${a}`)
      .then((r) => (r.ok ? r.json() : "failed"))
      .catch(() => "failed" as const)
      .then(setFound);
  };
  const pick = (i: number) => {
    const next = answers + i;
    setAnswers(next);
    if (next.length === QUESTIONS.length) ask(next);
  };
  const again = () => {
    setAnswers("");
    setFound(null);
  };
  const q = QUESTIONS[answers.length];
  return (
    <>
      <BackButton href="/characters" />
      <PageTitle>{t("Which character are you?", "আপনি কোন চরিত্র?")}</PageTitle>
      {q ? (
        <div className="mt-2">
          <div className="flex min-h-11 items-center justify-between text-sm tabular-nums text-ink-soft">
            {num(answers.length + 1)}/{num(QUESTIONS.length)}
            {answers && (
              <Button size="sm" variant="ghost" onClick={() => setAnswers(answers.slice(0, -1))}>
                <ArrowLeft size={16} aria-hidden /> {t("Back", "আগেরটি")}
              </Button>
            )}
          </div>
          <Progress value={(answers.length / QUESTIONS.length) * 100} className="mt-1" />
          <h2 className="mt-6 font-serif text-2xl leading-snug" aria-live="polite">
            {t(...q.q)}
          </h2>
          <ul className="mt-4 flex flex-col gap-2">
            {q.options.map((o, i) => (
              <li key={`${answers.length}-${i}`}>
                <button type="button" onClick={() => pick(i)} className="min-h-12 w-full rounded-xl border border-line-strong/50 bg-surface px-4 py-2 text-left transition-colors hover:border-forest hover:bg-forest-soft active:scale-[0.99]">
                  {t(...o.text)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : !found ? (
        <div role="status" aria-label={t("Loading", "লোড হচ্ছে")} className="mt-16 grid place-items-center text-forest">
          <Spinner size={28} />
        </div>
      ) : found === "failed" ? (
        <div role="alert" className="mt-10 text-center">
          <p>{t("Couldn't load", "লোড হয়নি")}</p>
          <Button size="sm" variant="outline" className="mt-3" onClick={() => ask(answers)}>
            {t("Try again", "আবার চেষ্টা করুন")}
          </Button>
        </div>
      ) : (
        <Result found={found} onAgain={again} />
      )}
    </>
  );
}

function Result({ found, onAgain }: { found: Match; onAgain: () => void }) {
  const t = useT();
  const share = useShareLink();
  const c = getCharacter(found.id)!;
  const also = found.also.map(getCharacter).filter((x): x is Character => !!x);
  return (
    <div role="status" className="mx-auto mt-4 max-w-md">
      <div className="overflow-hidden rounded-3xl text-center text-[#fdfaf0] shadow-md" style={{ background: `linear-gradient(rgb(12 18 24 / 0.5), rgb(12 18 24 / 0.72)), ${c.ground}` }}>
        <div className="px-5 py-8">
          <Emblem id={c.id} now className="mx-auto size-36 rounded-2xl shadow-lg" />
          <p className="mt-5 text-sm">{t("You are", "আপনি")}</p>
          <p className="break-words font-serif text-5xl leading-tight">{t(c.en, c.bn)}</p>
          <p className="mt-1 text-sm">{t(...writerOf(c))}</p>
          <p className="mt-4 text-lg">{t(...found.line)}</p>
          {found.shared.length > 0 && <p className="mt-4 text-sm">{found.shared.map((x) => t(TRAITS[x][0], TRAITS[x][1])).join(" · ")}</p>}
        </div>
      </div>
      <Link href={characterHref(c.id)} className={buttonClass("primary", "md", "mt-4 w-full")}>
        {t(`Meet ${c.en}`, `${c.bn}: দেখা করুন`)}
      </Link>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => void share(characterHref(c.id), t(`I am ${c.en}. Which character are you?`, `আমি ${c.bn}। আপনি কোন চরিত্র?`))}>
          <Share2 size={16} aria-hidden /> {t("Share", "শেয়ার")}
        </Button>
        <Button variant="outline" onClick={onAgain}>
          <RotateCcw size={16} aria-hidden /> {t("Again", "আবার")}
        </Button>
      </div>
      <p className="mt-8 text-center text-sm text-ink-soft">{t("And a little of", "আর খানিকটা")}</p>
      <ul className="mt-3 flex justify-center gap-6">
        {also.map((x) => (
          <li key={x.id}>
            <CharacterDot c={x} />
          </li>
        ))}
      </ul>
    </div>
  );
}
