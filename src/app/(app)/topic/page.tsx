import type { Metadata } from "next";
import { TopicIndex } from "@/components/catalog/topic-ui";
import { genreCounts, topicCounts } from "@/server/catalog/db";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Topics · বিষয়" };

/** Topics (D-125): periods, events and places that have enough books. */
export default async function Topics() {
  const none = (): Record<string, number> => ({});
  const [counts, genres] = await Promise.all([topicCounts().catch(none), genreCounts().catch(none)]);
  return <TopicIndex counts={counts} genreCounts={genres} />;
}
