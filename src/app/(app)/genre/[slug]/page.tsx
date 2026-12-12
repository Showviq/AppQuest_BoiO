import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { GenreView } from "@/components/catalog/genre-view";
import { PAGE, parseFilters } from "@/lib/catalog-params";
import { getGenre } from "@/lib/genres";
import { genreCounts, genreFirstPage, genreRails, isCatalogUnavailable, listWorks, topAuthors } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = getGenre((await params).slug);
  return g ? { title: `${g.en} · ${g.bn}` } : {};
}

/**
 * A genre page (D-028): header, sub-genres, Popular / New / Classics rails, top authors, then
 * every book in the genre with sort, language and period filters (in the URL).
 * No "Highest rated" rail yet: the catalog has no ratings to rank by.
 */
export default async function GenrePage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const g = getGenre(slug);
  if (!g) notFound();
  const { sort, lang, period } = parseFilters(sp);
  const filters = { genre: [g.slug], sort, lang, period };
  try {
    const [rails, authors, counts, list] = await Promise.all([
      genreRails(g.slug).catch(() => []),
      topAuthors([g.slug]).catch(() => []),
      genreCounts().catch((): Record<string, number> => ({})),
      lang || period ? listWorks({ ...filters, limit: PAGE, count: true }) : genreFirstPage(g.slug, sort, PAGE),
    ]);
    return (
      <GenreView
        slug={g.slug}
        rails={rails}
        authors={authors}
        count={counts[g.slug]}
        filters={filters}
        hits={list.hits}
        hasMore={list.hasMore}
        total={list.total ?? (lang || period ? undefined : counts[g.slug])}
      />
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
