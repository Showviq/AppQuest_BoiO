"use client";

import { Drama } from "lucide-react";
import Link from "next/link";
import { CharacterDot, useMet } from "@/components/characters/parts";
import { useNum, useT } from "@/components/i18n";
import { Badge, Rail } from "@/components/ui";
import { CHARACTERS, type Character, characterHref, getCharacter } from "@/lib/characters";

/** Home: the most hearted characters. */
export function PopularCharacters({ list }: { list: { id: string; hearts: number }[] }) {
  const t = useT();
  const num = useNum();
  return (
    <Rail className="gap-3 pb-2 pt-1" label={t("Popular characters", "জনপ্রিয় চরিত্র")}>
      {list.map(({ id, hearts }) => (
        <li key={id} className="shrink-0">
          <CharacterDot c={getCharacter(id)!} note={`♥ ${num(hearts)}`} />
        </li>
      ))}
    </Rail>
  );
}

/** A book page: who is in it. */
export function BookCast({ ids }: { ids: string[] }) {
  const t = useT();
  const cast = ids.map(getCharacter).filter((c): c is Character => !!c);
  if (!cast.length) return null;
  return (
    <section aria-labelledby="book-cast" className="mt-8">
      <h2 id="book-cast" className="mb-3 font-display text-lg font-semibold tracking-tight">
        {t("Characters", "চরিত্র")}
      </h2>
      <Rail className="gap-3 pb-1" label={t("Characters", "চরিত্র")}>
        {cast.map((c) => (
          <li key={c.id} className="shrink-0">
            <CharacterDot c={c} />
          </li>
        ))}
      </Rail>
    </section>
  );
}

/** My profile: everyone met in the books I read. Nothing until there is someone. */
export function MetCharacters() {
  const t = useT();
  const num = useNum();
  const known = useMet();
  const met = known ? CHARACTERS.filter((c) => known[c.id]?.met) : [];
  if (!met.length) return null;
  return (
    <section aria-labelledby="met" className="mt-8">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="met" className="font-display text-lg font-semibold tracking-tight">
          {t("Characters I've met", "যাদের সঙ্গে দেখা হয়েছে")}
        </h2>
        <Link href="/characters" className="text-sm font-semibold tabular-nums text-forest underline-offset-4 hover:underline">
          {num(met.length)}/{num(CHARACTERS.length)}
        </Link>
      </div>
      <Rail className="gap-3 pb-1" label={t("Characters I've met", "যাদের সঙ্গে দেখা হয়েছে")}>
        {met.map((c) => (
          <li key={c.id} className="shrink-0">
            <CharacterDot c={c} />
          </li>
        ))}
      </Rail>
    </section>
  );
}

/** Search: a character whose name was typed. */
export function CharacterHit({ c }: { c: Character }) {
  const t = useT();
  return (
    <Link href={characterHref(c.id)} className="mb-4 flex min-h-12 items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2 shadow-xs hover:border-line-strong">
      <span className="grid size-8 place-items-center rounded-full bg-forest-soft text-forest">
        <Drama size={16} aria-hidden />
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{c.bn}</span> <span className="text-sm text-ink-soft">· {c.en}</span>
      </span>
      <Badge>{t("Character", "চরিত্র")}</Badge>
    </Link>
  );
}
