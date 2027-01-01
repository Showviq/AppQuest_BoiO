import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { PublisherView } from "@/components/catalog/publisher-view";
import { filterQuery, parseFilters, parsePage } from "@/lib/catalog-params";
import { MOCK_PUBLISHERS } from "@/lib/mock/catalog-map";
import { canonicalId } from "@/server/catalog/canonical";
import { atPublisherEdition, getPublisher, getWorkHits, isCatalogUnavailable, listWorksPage } from "@/server/catalog/db";
import { catalogMeta } from "@/server/catalog/page-meta";
import { picksFor } from "@/lib/mock/staff-picks";
import { CatalogPageActions } from "@/components/catalog/page-actions";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { pageClaim } from "@/server/catalog/review";
import { followerCount, listPosts } from "@/server/reader/posts";
import { publisherPage } from "@/server/reader/publisher-page";
import { teamInvite, teamRole } from "@/server/reader/teams";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return catalogMeta("publisher", (await params).id);
}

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
    const studyFilters = { publisher: publisher.id, type: "study" as const };
    const role = teamRole(uid, publisher.id).catch(() => null);
    const [list, claim, pickHits, reports, study, followers, posts, team, invite, page] = await Promise.all([
      listWorksPage(filters, parsePage(sp)),
      pageClaim("publisher", publisher.id, uid).catch(() => undefined),
      getWorkHits(seed.map((x) => x.workId))
        .then((h) => atPublisherEdition(h, publisher.id))
        .catch(() => []),
      // Reports and documents, and study books, are not in the main list (docs/catalog/types.md "Book types"): their own tabs.
      listWorksPage(reportFilters, 1).catch(() => undefined),
      listWorksPage(studyFilters, 1).catch(() => undefined),
      followerCount(publisher.id, "publisher").catch(() => 0),
      listPosts(uid, { by: publisher.id, kind: "post" }).catch(() => undefined),
      role,
      teamInvite(uid, publisher.id).catch(() => null),
      role.then((r) => publisherPage(publisher.id, !!r)).catch(() => undefined),
    ]);
    const picks = pickHits.map((h) => ({ ...h, note: seed.find((x) => x.workId === h.work_id)?.note }));
    return (
        <PublisherView
          publisher={publisher}
          filters={filters}
          list={list}
          verified={claim?.claimed}
          picks={picks}
          followers={followers}
          posts={posts}
          team={team}
          invite={invite}
          // An unclaimed page has no look of its own: removing the owner takes it down.
          look={claim?.claimed ? page?.look : undefined}
          sections={claim?.claimed ? page?.sections : undefined}
          tab={typeof sp.tab === "string" ? sp.tab : undefined}
          reports={reports?.hits.length ? { list: reports, filters: reportFilters } : undefined}
          study={study?.hits.length ? { list: study, filters: studyFilters } : undefined}
          footer={<CatalogPageActions key="actions" staff={!!(await getStaff())} type="publisher" id={publisher.id} claim={claim} />}
        />
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
