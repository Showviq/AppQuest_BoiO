import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { GenreView } from "@/components/catalog/genre-view";
import { parseFilters, parsePage } from "@/lib/catalog-params";
import { getGenre } from "@/lib/genres";
import { genreCounts, genrePage, genreRails, isCatalogUnavailable, listWorksPage, sacredTexts } from "@/server/catalog/db";
import { topAuthors } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = getGenre((await params).slug);
  return g ? { title: `${g.en} · ${g.bn}` } : {};
}

/**
 * A genre page (D-028): header, sub-genres, Popular / New / Classics rails, top authors, then
 * every book in the genre with sort, language and period filters (in the URL).
 * With ?q= only what matches in this genre (D-124).
 * No "Highest rated" rail yet: the catalog has no ratings to rank by.
 */
export default async function GenrePage({ params, searchParams }: Props) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const g = getGenre(slug);
  if (!g) notFound();
  const { q, sort, lang, period } = parseFilters(sp);
  const page = parsePage(sp);
  const filters = { q, genre: [g.slug], sort, lang, period };
  // The rails introduce the genre: first page only, and not over search results.
  const intro = page === 1 && !q;
  try {
    const [rails, authors, counts, list, consult, sacred] = await Promise.all([
      intro ? genreRails(g.slug).catch(() => []) : [],
      intro ? topAuthors(g.slug).catch(() => []) : [],
      genreCounts().catch((): Record<string, number> => ({})),
      q || lang || period ? listWorksPage(filters, page) : genrePage(g.slug, sort, page),
      page > 1 || lang || period ? undefined : listWorksPage({ q, genre: [g.slug], type: "consult" }, 1).catch(() => undefined),
      g.slug === "religion" || g.parent === "religion" ? sacredTexts().then((s) => s.length > 0).catch(() => false) : false,
    ]);
    return (
      <GenreView
        slug={g.slug}
        rails={rails}
        authors={authors}
        count={counts[g.slug]}
        filters={filters}
        list={list}
        consult={consult}
        sacred={sacred}
      />
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
