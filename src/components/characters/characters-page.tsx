"use client";

import { ChevronRight, Search, SearchX, Sparkles, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { CharacterCard, useMet } from "@/components/characters/parts";
import { useNum, useT } from "@/components/i18n";
import { BackButton, Button, Chip, EmptyState, PageTitle, searchField } from "@/components/ui";
import { CHARACTERS, WORLDS, findCharacters } from "@/lib/characters";

type Show = "all" | "met" | "loved";

/** Everyone, by the world they live in; or the ones I met; or by hearts. */
export function CharactersPage({ hearts }: { hearts: Record<string, number> }) {
  const t = useT();
  const num = useNum();
  const known = useMet();
  const [q, setQ] = useState("");
  const [show, setShow] = useState<Show>("all");
  const met = CHARACTERS.filter((c) => known?.[c.id]?.met);
  const found = q.trim() ? findCharacters(q) : CHARACTERS;
  const list = show === "met" ? found.filter((c) => met.includes(c)) : show === "loved" ? found.toSorted((a, b) => (hearts[b.id] ?? 0) - (hearts[a.id] ?? 0)) : found;
  const grid = (cs: typeof list) => (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
      {cs.map((c) => (
        <li key={c.id}>
          <CharacterCard c={c} met={known?.[c.id]} hearts={hearts[c.id]} />
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <BackButton href="/more" />
      <PageTitle>{t("Characters", "চরিত্র")}</PageTitle>
      <Link href="/quiz/which-character" className="card-hover mb-4 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs">
        <Sparkles size={20} className="text-forest" aria-hidden />
        <span className="min-w-0 flex-1 font-medium">{t("Which character are you?", "আপনি কোন চরিত্র?")}</span>
        <ChevronRight size={18} aria-hidden />
      </Link>
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" aria-hidden />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Himu, Feluda…", "হিমু, ফেলুদা…")} aria-label={t("Search characters", "চরিত্র খুঁজুন")} className={searchField} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Chip active={show === "all"} onClick={() => setShow("all")}>
          {t("All", "সব")}
        </Chip>
        <Chip active={show === "met"} onClick={() => setShow("met")}>
          {t("Met", "দেখা হয়েছে")} <span className="tabular-nums opacity-70">{num(met.length)}/{num(CHARACTERS.length)}</span>
        </Chip>
        <Chip active={show === "loved"} onClick={() => setShow("loved")}>
          {t("Most loved", "সবচেয়ে প্রিয়")}
        </Chip>
      </div>

      {list.length === 0 ? (
        <div className="mt-8">
          {q.trim() ? (
            <EmptyState
              icon={SearchX}
              title={t(`No characters match “${q}”`, `“${q}”-এর সাথে মেলে এমন চরিত্র নেই`)}
              action={
                <Button size="sm" variant="outline" onClick={() => setQ("")}>
                  {t("Clear search", "খোঁজ মুছুন")}
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Sparkles} title={t("Mark a book as read to meet its people", "বই পড়া হলে চিহ্ন দিন, তার মানুষদের সঙ্গে দেখা হবে")} />
          )}
        </div>
      ) : show === "all" && !q.trim() ? (
        WORLDS.map((w) => (
          <section key={w.id} aria-labelledby={`w-${w.id}`} className="mt-8">
            <h2 id={`w-${w.id}`} className="mb-3 font-display text-lg font-semibold tracking-tight">
              {t(w.en, w.bn)} {w.by && <span className="text-sm font-normal text-ink-soft">{t(...w.by)}</span>}
            </h2>
            {grid(list.filter((c) => c.world === w.id))}
          </section>
        ))
      ) : (
        <div className="mt-6">{grid(list)}</div>
      )}
      {show !== "met" && (
        <Link href={q.trim() ? `/characters/all?q=${encodeURIComponent(q.trim())}` : "/characters/all"} className="card-hover mt-8 flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-xs">
          <Users size={20} className="text-forest" aria-hidden />
          <span className="min-w-0 flex-1 font-medium">{t("More characters", "আরও চরিত্র")}</span>
          <ChevronRight size={18} aria-hidden />
        </Link>
      )}
    </>
  );
}
