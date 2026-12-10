import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { CatalogPageActions } from "@/components/catalog/page-actions";
import { SeriesView } from "@/components/catalog/series-view";
import { getStaff } from "@/server/auth/roles";
import { canonicalId } from "@/server/catalog/canonical";
import { getSeries, isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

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
  // Readers have no series report yet; staff leave notes for the curator here too.
  const staff = !!(await getStaff());
  return (
    <>
      <SeriesView series={series} />
      {staff && <CatalogPageActions staff type="series" id={series.id} />}
    </>
  );
}
