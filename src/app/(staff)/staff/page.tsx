import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { DashboardView } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";
import { dashboard } from "@/server/catalog/curation";
import { isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Catalog staff dashboard: queue sizes, staff notes, curation runs and actions, catalog stats. */
export default async function CatalogAdminPage() {
  const staff = await getStaff();
  if (!staff) notFound();
  try {
    return <DashboardView d={await dashboard()} role={staff.role} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
