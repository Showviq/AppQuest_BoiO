import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { SacredTextView } from "@/components/catalog/sacred-text-view";
import { topicRef } from "@/components/catalog/topic-ref";
import { WorkView } from "@/components/catalog/work-view";
import { MOCK_WORKS } from "@/lib/mock/catalog-map";
import { canonicalId } from "@/server/catalog/canonical";
import { type AuthorAbout, authorsAbout, getWork, isCatalogUnavailable, workTrivia } from "@/server/catalog/db";
import { catalogMeta } from "@/server/catalog/page-meta";
import { CatalogPageActions } from "@/components/catalog/page-actions";
import { getStaff } from "@/server/auth/roles";
import { getSessionUserId } from "@/server/auth/session";
import { workEditable } from "@/server/catalog/review";
import type { CastPerson } from "@/lib/characters";
import { topicsOfSubjects } from "@/lib/topics";
import { charactersIn } from "@/server/characters";
import { peopleIn } from "@/server/characters/people";
import { type WorkStats, workStats } from "@/server/reader/library";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  return catalogMeta("work", (await params).id);
}

/** The one page per book: /book/<slug>. Slugs, work ids and old demo ids redirect here. */
export default async function BookPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edition?: string }>;
}) {
  const [{ id }, { edition }] = await Promise.all([params, searchParams]);
  let work;
  try {
    const wid = await canonicalId("work", "/book", id, MOCK_WORKS, edition ? `?edition=${encodeURIComponent(edition)}` : "");
    work = await getWork(wid);
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!work) notFound();
  if (work.sacred) return <SacredTextView work={work} />;
  const triviaP = workTrivia(work.id); // "Did you know?" (docs/catalog/pieces.md "Trivia")
  const statsP = workStats(work.id).catch((): WorkStats | undefined => undefined); // ratings from library.work_stats
  const castP = charactersIn(work.id).catch((): string[] => []);
  const peopleP = peopleIn("work", work.id).catch((): CastPerson[] => []);
  // An anthology (docs/catalog/types.md "Anthologies"): About the editors only, never a tab per writer.
  const about = await authorsAbout(
    work.authors.filter((a) => a.role === (work.anthology ? "editor" : "author")).map((a) => a.id),
    work.id,
  ).catch((): AuthorAbout[] => []);
  // A verified author / publisher of this book may edit its safe fields (docs/catalog/overview.md "Who may correct what").
  const editable = await workEditable(await getSessionUserId(), work.id).catch(() => null);
  // Each cover on this page once, named by its publisher and year: what "Report the cover" can point at.
  const covers = [
    ...new Map(work.editions.flatMap((e) => (e.cover_url ? [[e.cover_url, [e.publisher, e.pub_year].filter(Boolean).join(" · ")] as const] : []))),
  ].map(([url, label]) => ({ url, label }));
  const topics = topicsOfSubjects(work.subjects).slice(0, 4).map((x) => topicRef(x, 12));
  return (
    <>
      <WorkView work={work} topics={topics} editionId={edition} about={about} trivia={await triviaP} cast={await castP} people={await peopleP} stats={await statsP} />
      <CatalogPageActions staff={!!(await getStaff())} type="work" id={work.id} editable={editable} covers={covers} />
    </>
  );
}
