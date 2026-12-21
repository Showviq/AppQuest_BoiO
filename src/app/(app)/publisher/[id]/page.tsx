import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PublisherView } from "@/components/catalog/publisher-view";
import { PAGE, filterQuery, parseFilters } from "@/lib/catalog-params";
import { MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";
import { canonicalId } from "@/server/catalog/canonical";
import { atPublisherEdition, getPublisher, getWorkHits, isCatalogUnavailable, listWorksCached } from "@/server/catalog/db";
import { picksFor } from "@/lib/mock/staff-picks";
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
  // A search within the page's books (shown from 70 works) and its sort; both kept through redirects.
  const { q, sort } = parseFilters(sp);
  const own = filterQuery({ q, sort });
  try {
    const pid = await canonicalId("publisher", "/publisher", id, MOCK_PUBLISHERS, own ? `?${own}` : "");
    const publisher = await getPublisher(pid);
    if (!publisher) notFound();
    const filters = { publisher: publisher.id, q, sort };
    const uid = await getSessionUserId();
    const seed = picksFor(publisher.id);
    const reportFilters = { publisher: publisher.id, type: "report" as const };
    const [{ hits, hasMore }, claim, pickHits, reports] = await Promise.all([
      listWorksCached({ ...filters, limit: PAGE }),
      pageClaim("publisher", publisher.id, uid).catch(() => undefined),
      getWorkHits(seed.map((x) => x.workId))
        .then((h) => atPublisherEdition(h, publisher.id))
        .catch(() => []),
      // Reports and documents are unlisted (catalog/RULES.md "Book types"): their own tab.
      listWorksCached({ ...reportFilters, limit: PAGE }).catch(() => ({ hits: [], hasMore: false })),
    ]);
    const picks = pickHits.map((h) => ({ ...h, note: seed.find((x) => x.workId === h.work_id)?.note }));
    return (
      <>
        <PublisherView
          publisher={publisher}
          filters={filters}
          hits={hits}
          hasMore={hasMore}
          verified={claim?.claimed}
          picks={picks}
          reports={reports.hits.length ? { ...reports, filters: reportFilters } : undefined}
        />
        <CatalogPageActions staff={!!(await getStaff())} type="publisher" id={publisher.id} claim={claim} />
      </>
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
