"use client";

import { ChevronRight, Drama } from "lucide-react";
import Link from "next/link";
import { Emblem } from "@/components/characters/emblem";
import { CharacterDot, useMet } from "@/components/characters/parts";
import { PeopleDots } from "@/components/characters/people";
import { useNum, useT } from "@/components/i18n";
import { useRead } from "@/components/social/use-read";
import { Badge, Rail, buttonClass } from "@/components/ui";
import { CHARACTERS, type Character, type CastPerson, type ReaderCharacters, characterHref, getCharacter, writerOf } from "@/lib/characters";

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

/** A book or series page: who is in it, those with a page of their own first. */
export function BookCast({ ids, people }: { ids: string[]; people: CastPerson[] }) {
  const t = useT();
  const cast = ids.map(getCharacter).filter((c): c is Character => !!c);
  if (!cast.length && !people.length) return null;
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
        <PeopleDots people={people} />
      </Rail>
    </section>
  );
}

/** A profile: which character they are, and whom they love. `name`: another reader's; without it, mine. */
export function TheirCharacters({ handle, name }: { handle: string; name?: string }) {
  const t = useT();
  const { data } = useRead<ReaderCharacters>(`/api/readers/${encodeURIComponent(handle)}/characters`);
  if (!data) return null;
  const which = data.which && getCharacter(data.which);
  const loved = data.loved.map(getCharacter).filter((c): c is Character => !!c);
  const title = t("Favourite characters", "প্রিয় চরিত্র");
  const quiz = "/quiz/which-character";
  return (
    <>
      {which ? (
        <div className="mt-8 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs">
          <Link href={name ? characterHref(which.id) : quiz} className="group flex min-w-0 flex-1 items-center gap-3">
            <Emblem id={which.id} className="size-16 shrink-0 rounded-xl" />
            <span className="min-w-0">
              <span className="block truncate text-sm text-ink-soft">{name ? t(`${name} is`, `${name} হলেন`) : t("You are", "আপনি")}</span>
              <span className="block break-words font-serif text-xl leading-tight group-hover:text-forest">{t(which.en, which.bn)}</span>
              <span className="block truncate text-sm text-ink-soft">{t(...writerOf(which))}</span>
            </span>
          </Link>
          <Link href={name ? quiz : `${quiz}?again`} className={buttonClass("outline", "sm", "shrink-0")}>
            {name ? t("And you?", "আর আপনি?") : t("Retake", "আবার খেলুন")}
          </Link>
        </div>
      ) : (
        !name && (
          <Link href={quiz} className="card-hover mt-8 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs">
            <Drama size={20} className="text-forest" aria-hidden />
            <span className="flex-1 font-medium">{t("Which character are you?", "আপনি কোন চরিত্র?")}</span>
            <ChevronRight size={18} className="text-ink-soft" aria-hidden />
          </Link>
        )
      )}
      {loved.length + data.people.length > 0 && (
        <section aria-labelledby="loved" className="mt-8">
          <h2 id="loved" className="mb-3 font-display text-lg font-semibold tracking-tight">
            {title}
          </h2>
          <Rail className="gap-3 pb-1" label={title}>
            {loved.map((c) => (
              <li key={c.id} className="shrink-0">
                <CharacterDot c={c} />
              </li>
            ))}
            <PeopleDots people={data.people} />
          </Rail>
        </section>
      )}
    </>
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
