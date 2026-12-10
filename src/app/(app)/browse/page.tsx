import { CatalogSearch } from "@/components/catalog/catalog-search";
import { PAGE, parseFilters } from "@/lib/catalog-params";
import { type SeriesHit, catalogStats, listWorks, searchSeries } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseFilters(await searchParams);
  // Author / publisher lists live on their own pages.
  delete filters.author;
  delete filters.publisher;
  try {
    // A series the query names (or nearly): same cards and order as the suggestions dropdown.
    const seriesFor = filters.q && !filters.subject && !filters.era ? filters.q : null;
    const [{ hits, hasMore, bundle }, stats, series] = await Promise.all([
      listWorks({ ...filters, limit: PAGE }),
      catalogStats(),
      seriesFor ? searchSeries(seriesFor, 3).catch((): SeriesHit[] => []) : Promise.resolve([]),
    ]);
    return <CatalogSearch filters={filters} hits={hits} hasMore={hasMore} stats={stats} series={series} bundle={bundle} />;
  } catch {
    return <CatalogSearch filters={filters} hits={[]} hasMore={false} stats={null} offline />;
  }
}
