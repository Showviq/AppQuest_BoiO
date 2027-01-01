"use client";

// /topic (D-125): every topic, with a box to find one. The list and its rules: lib/topics.ts.

import { ChevronDown, SearchX } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GenreTile } from "@/components/catalog/genre-ui";
import { LiveSearch } from "@/components/catalog/live-search";
import { TopicCard } from "@/components/catalog/topic-chips";
import { topicRef } from "@/components/catalog/topic-ref";
import { useNum, useT } from "@/components/i18n";
import { BackButton, EmptyState, PageTitle, buttonClass } from "@/components/ui";
import { LIBERATION_WAR, TOPIC_GROUPS, type Topic, findTopics, matchesLiberationWar, offeredTopics } from "@/lib/topics";

type Counts = Record<string, number>;

/** A group shows this many until it is opened (two rows from sm). */
const GROUP_SHOWN = 6;
const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3";

/** Every topic, in its groups, the largest first; typing narrows them to one list. */
export function TopicIndex({ counts, genreCounts }: { counts: Counts; genreCounts: Counts }) {
  const t = useT();
  const num = useNum();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string[]>([]);
  const list = useMemo(() => offeredTopics(counts).sort((a, b) => (counts[b.slug] ?? 0) - (counts[a.slug] ?? 0)), [counts]);
  const label = t("Find a topic", "বিষয় খুঁজুন");
  const war = (
    <li>
      <GenreTile g={LIBERATION_WAR} count={genreCounts[LIBERATION_WAR.slug]} row />
    </li>
  );
  const cards = (xs: Topic[]) =>
    xs.map((x) => (
      <li key={x.slug}>
        <TopicCard x={topicRef(x, 20)} count={counts[x.slug]} />
      </li>
    ));
  const wanted = q.trim().length > 1 ? new Set(findTopics(q).map((x) => x.slug)) : null;
  const hits = wanted && list.filter((x) => wanted.has(x.slug));
  const warHit = matchesLiberationWar(q);
  return (
    <>
      <BackButton href="/discover" />
      <PageTitle>{t("Topics", "বিষয়")}</PageTitle>
      <LiveSearch q="" onSearch={setQ} placeholder={label} label={label} />
      {hits ? (
        hits.length || warHit ? (
          <ul className={`mt-5 ${GRID}`}>
            {warHit && war}
            {cards(hits)}
          </ul>
        ) : (
          <EmptyState
            icon={SearchX}
            title={t("No such topic yet", "এই বিষয়টি এখনো নেই")}
            action={
              <Link href={`/browse?q=${encodeURIComponent(q.trim())}`} className={buttonClass("secondary", "sm")}>
                {t("Search all books", "সব বইয়ে খুঁজুন")}
              </Link>
            }
          />
        )
      ) : (
        TOPIC_GROUPS.map((g) => {
          const all = list.filter((x) => x.group === g.id);
          if (!all.length) return null;
          const first = g.id === "event" ? GROUP_SHOWN - 1 : GROUP_SHOWN;
          const whole = open.includes(g.id) || all.length <= first + 1;
          return (
            <section key={g.id} aria-labelledby={`h-t-${g.id}`} className="mt-7">
              <h2 id={`h-t-${g.id}`} className="mb-3 font-display text-xl font-extrabold tracking-tight">
                {t(g.en, g.bn)}
              </h2>
              <ul className={GRID}>
                {g.id === "event" && war}
                {cards(whole ? all : all.slice(0, first))}
              </ul>
              {!whole && (
                <button type="button" onClick={() => setOpen([...open, g.id])} className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-forest underline-offset-4 hover:underline">
                  {t(`${num(all.length - first)} more`, `আরও ${num(all.length - first)}টি`)} <ChevronDown size={16} aria-hidden />
                </button>
              )}
            </section>
          );
        })
      )}
    </>
  );
}
