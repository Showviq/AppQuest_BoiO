import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { LinksView } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";
import { linkIssues } from "@/server/catalog/curation";
import { isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** Broken outside links (catalog.link_issue; docs/catalog/pieces.md "External links"): confirmed ones first. */
export default async function LinksPage() {
  if (!(await getStaff())) notFound();
  try {
    return <LinksView items={await linkIssues("open")} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
