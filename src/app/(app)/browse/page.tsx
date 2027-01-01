import { CatalogSearch } from "@/components/catalog/catalog-search";
import { parseFilters, parsePage } from "@/lib/catalog-params";
import { type PieceHit, type SeriesHit, catalogStats, listWorksPage, searchPieces, searchSeries } from "@/server/catalog/db";
import { type EntityPage, listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const filters = parseFilters(sp);
  const page = parsePage(sp);
  // Author / publisher lists live on their own pages.
  delete filters.author;
  delete filters.publisher;
  delete filters.type;
  try {
    // A series the query names (or nearly): same cards and order as the suggestions dropdown.
    // First page only: later pages are just the books.
    const seriesFor = page === 1 && filters.q && !filters.subject && !filters.genre && !filters.period ? filters.q : null;
    // Discover search is grouped (D-027): matching authors and publishers above the books.
    const none: EntityPage = { hits: [], hasMore: false };
    const [list, stats, series, people, publishers, pieces, documents] = await Promise.all([
      listWorksPage(filters, page),
      catalogStats(),
      seriesFor ? searchSeries(seriesFor, 3).catch((): SeriesHit[] => []) : Promise.resolve([]),
      seriesFor ? listEntities("person", { q: seriesFor, limit: 4 }).catch(() => none) : none,
      seriesFor ? listEntities("publisher", { q: seriesFor, limit: 3 }).catch(() => none) : none,
      seriesFor ? searchPieces(seriesFor, 4).catch((): PieceHit[] => []) : Promise.resolve([]),
      // Study books, reports and magazine issues: a group of their own under the books (docs/catalog/types.md "Book types").
      page === 1 && filters.q ? listWorksPage({ ...filters, type: "documents" }, 1).catch(() => undefined) : undefined,
    ]);
    return (
      <CatalogSearch
        filters={filters}
        list={list}
        stats={stats}
        series={series}
        people={people.hits}
        publishers={publishers.hits}
        pieces={pieces}
        documents={documents}
      />
    );
  } catch {
    return <CatalogSearch filters={filters} list={{ hits: [], hasMore: false, page: 1 }} stats={null} offline />;
  }
}
