import { notFound, permanentRedirect } from "next/navigation";
import { Suspense } from "react";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { WorkReviews } from "@/components/catalog/work-reviews";
import { getWork, isCatalogUnavailable, resolveKey } from "@/server/catalog/db";

export const dynamic = "force-dynamic";

/** All reviews of a book: /book/<slug>/reviews?sort=popular|recent. */
export default async function BookReviewsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let key = id;
  try {
    key = decodeURIComponent(id);
  } catch {}
  let work;
  try {
    const r = await resolveKey("work", key);
    if (!r) notFound();
    if (r.slug && r.slug !== key) permanentRedirect(`/book/${encodeURIComponent(r.slug)}/reviews`);
    work = await getWork(r.id);
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
  if (!work) notFound();
  return (
    <Suspense>
      <WorkReviews workId={work.id} title={work.title} href={`/book/${encodeURIComponent(work.slug ?? work.id)}`} />
    </Suspense>
  );
}
