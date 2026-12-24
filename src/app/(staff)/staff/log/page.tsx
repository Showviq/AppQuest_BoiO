import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { LogView } from "@/components/catalog/curation-admin";
import { getStaff } from "@/server/auth/roles";
import { type LogFilter, curationLog, logFacets } from "@/server/catalog/curation";
import { isCatalogUnavailable } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

const PER_PAGE = 30;
const WORD = /^[\w:.\-]{1,80}$/;

/** Every curation action, filterable by run / action / pattern / entity; each one revocable. */
export default async function LogPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  if (!(await getStaff())) notFound();
  const sp = await searchParams;
  const run = Number(sp.run);
  const filter: LogFilter = {
    run: Number.isInteger(run) && run > 0 ? run : undefined,
    action: sp.action && WORD.test(sp.action) ? sp.action : undefined,
    pattern: sp.pattern ? sp.pattern.slice(0, 200) : undefined,
    type: sp.type && WORD.test(sp.type) ? sp.type : undefined,
    entity: sp.entity?.trim() || undefined,
    revoked: sp.revoked === "true" ? true : sp.revoked === "false" ? false : undefined,
  };
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  try {
    const [{ items, hasMore }, facets] = await Promise.all([curationLog(filter, (page - 1) * PER_PAGE, PER_PAGE), logFacets()]);
    return <LogView filter={filter} facets={facets} items={items} page={page} hasMore={hasMore} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
