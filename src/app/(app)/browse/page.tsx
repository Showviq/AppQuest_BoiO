import { CatalogSearch } from "@/components/catalog/catalog-search";
import { PAGE, parseFilters } from "@/lib/catalog-params";
import { type PieceHit, type SeriesHit, catalogStats, listWorks, searchPieces, searchSeries } from "@/server/catalog/db";
import { type EntityPage, listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseFilters(await searchParams);
  // Author / publisher lists live on their own pages.
  delete filters.author;
  delete filters.publisher;
  try {
    // A series the query names (or nearly): same cards and order as the suggestions dropdown.
    const seriesFor = filters.q && !filters.subject && !filters.genre && !filters.period ? filters.q : null;
    // Discover search is grouped (D-027): matching authors and publishers above the books.
    const none: EntityPage = { hits: [], hasMore: false };
    const [{ hits, hasMore, bundle, total }, stats, series, people, publishers, pieces] = await Promise.all([
      listWorks({ ...filters, limit: PAGE, count: !filters.q && Boolean(filters.genre || filters.lang || filters.period || filters.subject) }),
      catalogStats(),
      seriesFor ? searchSeries(seriesFor, 3).catch((): SeriesHit[] => []) : Promise.resolve([]),
      seriesFor ? listEntities("person", { q: seriesFor, limit: 4 }).catch(() => none) : none,
      seriesFor ? listEntities("publisher", { q: seriesFor, limit: 3 }).catch(() => none) : none,
      seriesFor ? searchPieces(seriesFor, 4).catch((): PieceHit[] => []) : Promise.resolve([]),
    ]);
    return (
      <CatalogSearch
        filters={filters}
        hits={hits}
        hasMore={hasMore}
        stats={stats}
        series={series}
        bundle={bundle}
        people={people.hits}
        publishers={publishers.hits}
        pieces={pieces}
        total={total}
      />
    );
  } catch {
    return <CatalogSearch filters={filters} hits={[]} hasMore={false} stats={null} offline />;
  }
}
