import { DiscoverView } from "@/components/catalog/discover-view";
import { topicRef } from "@/components/catalog/topic-ref";
import { FEATURED_TOPICS, offeredTopics } from "@/lib/topics";
import { discoverRails, genreCounts, topicCounts } from "@/server/catalog/db";
import { authorsByGenre } from "@/server/catalog/entities";
import { lovedSeries } from "@/server/reader/series";

export const dynamic = "force-dynamic";

/** Genre rails after Popular / New / Classics (D-028). Rails with too few books are left out. */
const RAIL_GENRES = ["thriller-mystery", "translated", "liberation-war", "poetry", "children"];

/** Discover shows this many genres above its row of authors; the rest are on /authors. */
const AUTHOR_GENRES = 8;

/** Front door for books: search, Browse by genre, then rails. Rails with no data are left out. */
export default async function Discover() {
  const [rails, counts, loved, authors, topics] = await Promise.all([
    discoverRails(RAIL_GENRES).catch(() => []),
    genreCounts().catch((): Record<string, number> => ({})),
    lovedSeries().catch(() => []),
    authorsByGenre().catch(() => []),
    topicCounts().catch((): Record<string, number> => ({})),
  ]);
  const row = offeredTopics(topics)
    .filter((x) => FEATURED_TOPICS.includes(x.slug))
    .sort((a, b) => FEATURED_TOPICS.indexOf(a.slug) - FEATURED_TOPICS.indexOf(b.slug))
    .map((x) => ({ ...topicRef(x, 20), count: topics[x.slug] }));
  return <DiscoverView rails={rails} counts={counts} loved={loved} authors={authors.slice(0, AUTHOR_GENRES)} topics={row} />;
}
