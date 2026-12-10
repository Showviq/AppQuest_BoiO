import { CatalogSearch } from "@/components/catalog/catalog-search";
import { PAGE, parseFilters } from "@/lib/catalog-params";
import { catalogStats, listWorks } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

export default async function BrowsePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const filters = parseFilters(await searchParams);
  // Author / publisher lists live on their own pages.
  delete filters.author;
  delete filters.publisher;
  try {
    const [{ hits, hasMore }, stats] = await Promise.all([listWorks({ ...filters, limit: PAGE }), catalogStats()]);
    return <CatalogSearch filters={filters} hits={hits} hasMore={hasMore} stats={stats} />;
  } catch {
    return <CatalogSearch filters={filters} hits={[]} hasMore={false} stats={null} offline />;
  }
}
