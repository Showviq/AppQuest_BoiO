"use client";

import { Award, BookOpenText, Clapperboard, Languages, Lightbulb, ListOrdered, Newspaper, ShieldAlert, Sparkles, UserRound } from "lucide-react";
import { useId, useState } from "react";
import { useLang, useNum, useT } from "@/components/i18n";
import { Card } from "@/components/ui";
import type { Trivia, TriviaKind } from "@/server/catalog/db";

const ICON: Record<TriviaKind, typeof Award> = {
  adaptation: Clapperboard,
  award: Award,
  listed: ListOrdered,
  banned: ShieldAlert,
  serialised: Newspaper,
  translations: Languages,
  inspired_by: Sparkles,
  inspired: Sparkles,
  first_appearance: UserRound,
};
const SHOWN = 3;

/**
 * "জানেন কি? / Did you know?" (docs/catalog/pieces.md "Trivia"): the strongest facts first, the rest
 * behind "More". Data-made sentences only; hidden when there are none.
 */
export function WorkTrivia({ items }: { items: Trivia[] }) {
  const t = useT();
  const num = useNum();
  const { lang } = useLang();
  const [open, setOpen] = useState(false);
  const listId = useId();
  if (!items.length) return null;
  const shown = open ? items : items.slice(0, SHOWN);
  return (
    <section aria-labelledby={`${listId}-h`} className="mt-8">
      <Card className="px-4 py-4">
        <h2 id={`${listId}-h`} className="mb-3 flex items-center gap-2 font-display text-lg font-semibold tracking-tight">
          <Lightbulb size={20} className="text-marigold" aria-hidden />
          {t("Did you know?", "জানেন কি?")}
        </h2>
        <ul id={listId} className="space-y-3">
          {shown.map((f) => {
            const Icon = ICON[f.kind] ?? BookOpenText;
            return (
              <li key={f.id} className="flex gap-3 text-sm leading-relaxed text-ink">
                <Icon size={16} className="mt-0.5 shrink-0 text-forest" aria-hidden />
                <span>{lang === "bn" ? f.text_bn : f.text_en}</span>
              </li>
            );
          })}
        </ul>
        {items.length > SHOWN && (
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen(!open)}
            className="mt-2 min-h-9 rounded-full px-2 text-sm font-semibold text-forest underline-offset-4 hover:underline"
          >
            {open ? t("Less", "কম") : t(`More (${items.length - SHOWN})`, `আরও (${num(items.length - SHOWN)})`)}
          </button>
        )}
      </Card>
    </section>
  );
}
