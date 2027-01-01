"use client";

// Topics (D-125) outside /topic: Discover's row, and the chips under a book's genres. They come from the server
// (lib/topic-ref.ts): importing lib/topics here would put the whole list into both pages.

import Link from "next/link";
import { GenreTile, IconTile } from "@/components/catalog/genre-ui";
import { RailHead } from "@/components/home/parts";
import { useNum, useT } from "@/components/i18n";
import { Rail } from "@/components/ui";
import { groupNum } from "@/lib/dates";
import { getGenre } from "@/lib/genres";
import { type TopicRef, topicHref } from "@/lib/topic-ref";

export type CountedTopic = TopicRef & { count?: number };
const LIBERATION_WAR = getGenre("liberation-war")!;

export function TopicCard({ x, count }: { x: TopicRef; count?: number }) {
  const t = useT();
  const num = useNum();
  return (
    <Link href={topicHref(x.slug)} className="group flex h-full min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3 shadow-xs transition-colors hover:border-line-strong hover:bg-surface-2">
      <IconTile tint={x.tint} className="size-10">{x.icon}</IconTile>
      <span className="min-w-0">
        <span className="line-clamp-2 block text-sm font-semibold leading-tight group-hover:text-forest">{t(x.en, x.bn)}</span>
        {!!count && (
          <span className="mt-0.5 block text-2xs tabular-nums text-ink-soft">
            {num(groupNum(count))} {t("books", "বই")}
          </span>
        )}
      </span>
    </Link>
  );
}

/** Discover's row: 1971 (a genre) first, then a few topics of each kind. */
export function TopicRail({ topics, warCount }: { topics: CountedTopic[]; warCount?: number }) {
  const t = useT();
  if (!topics.length) return null;
  return (
    <section aria-labelledby="h-d-topics" className="mt-8">
      <RailHead id="h-d-topics" title={t("Topics", "বিষয়")} href="/topic" more={t("See all", "সব দেখুন")} />
      <Rail className="gap-2 pb-2">
        <li className="w-48 shrink-0">
          <GenreTile g={LIBERATION_WAR} count={warCount} row />
        </li>
        {topics.map(({ count, ...x }) => (
          <li key={x.slug} className="w-48 shrink-0">
            <TopicCard x={x} count={count} />
          </li>
        ))}
      </Rail>
    </section>
  );
}

const chip = "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-dashed border-line-strong/60 bg-surface pl-1.5 pr-3 text-xs font-medium text-ink transition-colors hover:border-line-strong hover:bg-surface-2";

/** On a book's page, under its genres. */
export function TopicChips({ topics, className = "" }: { topics: TopicRef[]; className?: string }) {
  const t = useT();
  if (!topics.length) return null;
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label={t("Topics", "বিষয়")}>
      {topics.map((x) => (
        <li key={x.slug}>
          <Link href={topicHref(x.slug)} className={chip}>
            <IconTile tint={x.tint} className="size-5">{x.icon}</IconTile>
            {t(x.en, x.bn)}
          </Link>
        </li>
      ))}
    </ul>
  );
}
