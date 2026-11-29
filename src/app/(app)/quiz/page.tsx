"use client";

import { ChevronRight, Flame, ListX, Sparkles, Timer, Trophy } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Badge, Button, Chip, EmptyState, PageTitle, Rail, buttonClass } from "@/components/ui";
import { useTerm } from "@/lib/i18n-terms";
import { quizCategories, quizzes } from "@/lib/mock/fandom";

export default function Quizzes() {
  const [cat, setCat] = useState<string | null>(null);
  const t = useT();
  const n = useNum();
  const term = useTerm();
  const daily = quizzes.find((q) => q.id === "daily")!;
  const list = quizzes.filter((q) => q.id !== "daily" && (!cat || q.category === cat));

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
        {t("Quizzes", "কুইজ")}
      </PageTitle>

      <Link href={`/quiz/${daily.id}`} className="card-hover block rounded-2xl bg-forest p-5 text-on-forest shadow-sm">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Flame size={16} aria-hidden /> {t("Daily challenge", "আজকের চ্যালেঞ্জ")}
        </p>
        <p className="mt-1 font-serif text-2xl">{t(`${daily.questions.length} questions`, `${n(daily.questions.length)}টি প্রশ্ন`)}</p>
        <p className="mt-3 inline-flex h-9 items-center rounded-full bg-on-forest px-4 text-sm font-semibold text-forest">
          {t(`Play · +${daily.xp} XP`, `খেলুন · +${n(daily.xp)} XP`)}
        </p>
      </Link>

      <Link
        href="/quiz/which-character"
        className="card-hover mt-3 flex items-center gap-3 rounded-2xl border border-line bg-surface p-4 shadow-xs"
      >
        <Sparkles size={20} className="shrink-0 text-gold" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{t("Which character are you?", "আপনি কোন চরিত্র?")}</span>
        <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
      </Link>

      <Rail as="div" className="mt-8 gap-2" role="group" label={t("Categories", "বিভাগ")}>
        {quizCategories.map((c) => (
          <Chip key={c} active={cat === c} onClick={() => setCat(cat === c ? null : c)}>
            {term(c)}
          </Chip>
        ))}
      </Rail>

      <ul className="mt-3 divide-y divide-line">
        {list.map((q) => (
          <li key={q.id}>
            <Link href={`/quiz/${q.id}`} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-4 transition-colors hover:bg-surface-2">
              <div className="min-w-0 flex-1">
                <p className="font-medium group-hover:text-forest">{t(q.title, q.titleBn ?? q.title)}</p>
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-ink-soft">
                  {term(q.category)} · {t(`${q.questions.length} Q`, `${n(q.questions.length)} প্রশ্ন`)} ·{" "}
                  <span className="inline-flex items-center gap-1">
                    <Timer size={13} aria-hidden /> {t(`${q.seconds}s`, `${n(q.seconds)} সে.`)}
                  </span>
                </p>
              </div>
              <Badge tone="gold">+{n(q.xp)} XP</Badge>
              <ChevronRight size={18} className="shrink-0 text-ink-soft" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      {list.length === 0 && (
        <EmptyState
          compact
          icon={ListX}
          title={t("No quizzes yet", "এখনো কোনো কুইজ নেই")}
          action={
            <Button size="sm" variant="outline" onClick={() => setCat(null)}>
              {t("All categories", "সব বিভাগ")}
            </Button>
          }
        />
      )}
    </>
  );
}
