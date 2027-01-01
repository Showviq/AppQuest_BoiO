import { notFound } from "next/navigation";
import { CatalogBusy } from "@/components/catalog/catalog-busy";
import { ReviewQueue } from "@/components/catalog/review-queue";
import type { QueueStatus } from "@/lib/catalog-review";
import { getStaff } from "@/server/auth/roles";
import { isCatalogUnavailable } from "@/server/catalog/db";
import { queueCounts, queuePage } from "@/server/catalog/review";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false } };

const PER_PAGE = 20;
const STATUSES: QueueStatus[] = ["open", "skipped", "decided"];

/** Librarians' review queue (docs/catalog/overview.md "Who may correct what"). Staff only: anyone else gets a 404. */
export default async function ReviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const staff = await getStaff();
  if (!staff) notFound();
  const sp = await searchParams;
  const status = STATUSES.includes(sp.status as QueueStatus) ? (sp.status as QueueStatus) : "open";
  const kind = sp.kind && /^[a-z_]{1,40}$/.test(sp.kind) ? sp.kind : undefined;
  const page = Math.max(1, Math.min(10_000, Number(sp.page) || 1));
  try {
    const [counts, { items, hasMore }] = await Promise.all([
      queueCounts(status),
      queuePage({ status, kind, offset: (page - 1) * PER_PAGE, limit: PER_PAGE }),
    ]);
    return <ReviewQueue status={status} kind={kind ?? null} page={page} counts={counts} items={items} hasMore={hasMore} role={staff.role} />;
  } catch (e) {
    if (isCatalogUnavailable(e)) return <CatalogBusy />;
    throw e;
  }
}
