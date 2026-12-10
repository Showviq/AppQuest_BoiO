import { EntityDirectory } from "@/components/catalog/entity-directory";
import { listEntities } from "@/server/catalog/entities";

export const dynamic = "force-dynamic";

/** All publishers in the catalog, most books first, with their own search (?q=). */
export default async function Publishers({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const sp = await searchParams;
  const q = (Array.isArray(sp.q) ? sp.q[0] : sp.q ?? "").trim().slice(0, 80);
  try {
    const { hits, hasMore } = await listEntities("publisher", { q });
    return <EntityDirectory kind="publisher" q={q} initial={hits} hasMore={hasMore} />;
  } catch {
    return <EntityDirectory kind="publisher" q={q} initial={[]} hasMore={false} offline />;
  }
}
