import { DiscoverView } from "@/components/catalog/discover-view";
import { discoverRails, genreCounts } from "@/server/catalog/db";
import { lovedSeries } from "@/server/reader/series";

export const dynamic = "force-dynamic";

/** Genre rails after Popular / New / Classics (D-028). Rails with too few books are left out. */
const RAIL_GENRES = ["thriller-mystery", "translated", "liberation-war", "poetry", "children"];

/** Front door for books: search, Browse by genre, then rails. Rails with no data are left out. */
export default async function Discover() {
  const [rails, counts, loved] = await Promise.all([
    discoverRails(RAIL_GENRES).catch(() => []),
    genreCounts().catch((): Record<string, number> => ({})),
    lovedSeries().catch(() => []),
  ]);
  return <DiscoverView rails={rails} counts={counts} loved={loved} />;
}
