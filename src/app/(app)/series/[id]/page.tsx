import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { SeriesView } from "@/components/catalog/series-view";
import { getStaff } from "@/server/auth/roles";
import { canonicalId } from "@/server/catalog/canonical";
import { getSeries, isCatalogUnavailable } from "@/server/catalog/db";
import { catalogMeta } from "@/server/catalog/page-meta";
import type { CastPerson } from "@/lib/characters";
import { charactersOfSeries } from "@/server/characters";
import { peopleIn } from "@/server/characters/people";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return catalogMeta("series", (await params).id);
}

/** The one page per series: /series/<slug>. Series ids redirect here. */
export default async function SeriesPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let series;
  try {
    series = await getSeries(await canonicalId("series", "/series", id, {}));
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!series) notFound();
  const [staff, cast, people] = await Promise.all([
    getStaff(),
    charactersOfSeries(series.id).catch((): string[] => []),
    peopleIn("series", series.id).catch((): CastPerson[] => []),
  ]);
  return <SeriesView series={series} staff={!!staff} cast={cast} people={people} />;
}
