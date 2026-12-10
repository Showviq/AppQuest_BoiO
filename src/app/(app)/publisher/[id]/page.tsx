import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PublisherView } from "@/components/catalog/publisher-view";
import { PAGE, parseFilters } from "@/lib/catalog-params";
import { MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";
import { canonicalId } from "@/server/catalog/canonical";
import { getPublisher, isCatalogUnavailable, listWorks } from "@/server/catalog/db";
import { CatalogPageActions } from "@/components/catalog/page-actions";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { pageClaim } from "@/server/catalog/review";

export const dynamic = "force-dynamic";

/** The one page per publisher: /publisher/<slug>. Publisher ids and old demo ids redirect here. */
export default async function PublisherPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const { sort } = parseFilters(sp);
  try {
    const pid = await canonicalId("publisher", "/publisher", id, MOCK_PUBLISHERS, sort === "newest" ? "?sort=newest" : "");
    const publisher = await getPublisher(pid);
    if (!publisher) notFound();
    const filters = { publisher: publisher.id, sort: sort === "newest" ? sort : undefined };
    const uid = await getSessionUserId();
    const [{ hits, hasMore }, claim] = await Promise.all([
      listWorks({ ...filters, limit: PAGE }),
      pageClaim("publisher", publisher.id, uid).catch(() => undefined),
    ]);
    return (
      <>
        <PublisherView publisher={publisher} filters={filters} hits={hits} hasMore={hasMore} verified={claim?.claimed} />
        <CatalogPageActions staff={!!(await getStaff())} type="publisher" id={publisher.id} claim={claim} />
      </>
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
