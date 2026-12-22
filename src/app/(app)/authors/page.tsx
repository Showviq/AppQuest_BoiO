import { EntityDirectory } from "@/components/catalog/entity-directory";
import { parsePage } from "@/lib/catalog-params";
import { entityPage } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** All authors in the catalog, most books first, with their own search (?q=) and numbered pages (?page=). */
export default async function Authors({ searchParams }: { searchParams: Promise<{ q?: string | string[]; page?: string | string[] }> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 80);
  try {
    return <EntityDirectory kind="person" q={q} {...await entityPage("person", q, parsePage(sp))} />;
  } catch {
    return <EntityDirectory kind="person" q={q} hits={[]} page={1} pages={1} offline />;
  }
}
