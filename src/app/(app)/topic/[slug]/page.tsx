import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { TopicView } from "@/components/catalog/topic-view";
import { topicRef } from "@/components/catalog/topic-ref";
import { parseFilters, parsePage } from "@/lib/catalog-params";
import { TOPIC_MIN, getTopic } from "@/lib/topics";
import { isCatalogUnavailable, listWorksPage, topicCounts } from "@/server/catalog/db";
import { topicAuthors } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const x = getTopic((await params).slug);
  return x ? { title: `${x.en} · ${x.bn}` } : {};
}

/** Books set in or about one period, event or place (D-125), with search, genres and the filters of every list. */
export default async function TopicPage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const x = getTopic(slug);
  if (!x) notFound();
  const { q, sort, genre, lang, period } = parseFilters(sp);
  const filters = { q, sort, genre, lang, period };
  try {
    const [counts, list, authors] = await Promise.all([topicCounts(), listWorksPage({ ...filters, topic: x.slug }, parsePage(sp)), topicAuthors(x.slug).catch(() => [])]);
    if ((counts[x.slug] ?? 0) < TOPIC_MIN) notFound();
    return <TopicView topic={topicRef(x, 30)} count={counts[x.slug]} filters={filters} list={list} authors={authors} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
