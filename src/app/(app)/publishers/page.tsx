import { EntityDirectory } from "@/components/catalog/entity-directory";
import { parsePage } from "@/lib/catalog-params";
import { entityPage } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** All publishers in the catalog, most books first, with their own search (?q=) and numbered pages (?page=). */
export default async function Publishers({ searchParams }: { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 80);
  try {
    return <EntityDirectory kind="publisher" q={q} {...await entityPage("publisher", q, parsePage(sp))} />;
  } catch {
    return <EntityDirectory kind="publisher" q={q} hits={[]} page={1} pages={1} offline />;
  }
}
