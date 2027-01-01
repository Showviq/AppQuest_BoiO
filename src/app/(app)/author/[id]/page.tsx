import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AuthorView } from "@/components/catalog/author-view";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { filterQuery, parseFilters, parsePage } from "@/lib/catalog-params";
import { MOCK_PEOPLE } from "@/lib/mock/catalog-map";
import { canonicalId } from "@/server/catalog/canonical";
import { authorPieces, authorSets, booksAbout, getPerson, isCatalogUnavailable, listWorksPage } from "@/server/catalog/db";
import { catalogMeta } from "@/server/catalog/page-meta";
import { CatalogPageActions } from "@/components/catalog/page-actions";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { pageClaim } from "@/server/catalog/review";
import { followerCount, listPosts } from "@/server/reader/posts";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return catalogMeta("person", (await params).id);
}

/** The one page per author: /author/<slug>. Person ids and old demo author ids redirect here. */
export default async function AuthorPage({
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
    const pid = await canonicalId("person", "/author", id, MOCK_PEOPLE, own ? `?${own}` : "");
    const person = await getPerson(pid);
    if (!person) notFound();
    const filters = { author: person.id, q, sort };
    const uid = await getSessionUserId();
    // Anthologies they wrote for go to "Appears in" (docs/catalog/types.md "Anthologies").
    const anthologies = { author: person.id, anthology: "only" as const };
    const studyFilters = { author: person.id, type: "study" as const };
    const [list, appears, study, pieces, claim, sets, posts, ownPieces, followers, about] = await Promise.all([
      listWorksPage(filters, parsePage(sp)),
      listWorksPage(anthologies, 1),
      listWorksPage(studyFilters, 1).catch(() => undefined),
      authorPieces(person.id),
      pageClaim("person", person.id, uid).catch(() => undefined),
      // Volumes and boxed sets fold into one card per set (docs/catalog/series.md "Author pages: sets").
      authorSets(person.id).catch(() => []),
      listPosts(uid, { by: person.id, kind: "post" }).catch(() => undefined),
      listPosts(uid, { by: person.id, kind: "piece" }).catch(() => undefined),
      followerCount(person.id).catch(() => 0),
      booksAbout(person.id).catch(() => []),
    ]);
    return (
      <>
        <AuthorView
          person={person}
          filters={filters}
          list={list}
          appearsIn={{ filters: anthologies, list: appears }}
          study={study?.hits.length ? { filters: studyFilters, list: study } : undefined}
          pieces={pieces}
          sets={sets}
          verified={claim?.claimed}
          posts={posts}
          ownPieces={ownPieces}
          followers={followers}
          about={about}
        />
        <CatalogPageActions staff={!!(await getStaff())} type="person" id={person.id} claim={claim} dead={!!(person.died || person.profile?.died)} />
      </>
    );
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
